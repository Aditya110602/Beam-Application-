import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PERMISSIONS } from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';
import { TasksService } from './tasks.service';

@Injectable()
export class TimeLogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tasksService: TasksService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
  ) {}

  async getActiveTimer(actor: AuthActor) {
    return this.prisma.timeLog.findFirst({
      where: { userId: actor.id, endedAt: null, deletedAt: null },
      include: { task: { select: { id: true, title: true, estimatedMinutes: true } } },
    });
  }

  async listScopedTimeLogs(actor: AuthActor) {
    const scope = this.policyService.assertPermission(actor, PERMISSIONS.TIME_LOG);
    const canApprove = this.policyService.hasPermission(actor, PERMISSIONS.TIME_APPROVE);

    let userIds: string[] | undefined = [actor.id];
    if (canApprove) {
      const approveScope = this.policyService.getScope(actor, PERMISSIONS.TIME_APPROVE);
      if (approveScope === 'company') {
        userIds = undefined;
      } else if (approveScope === 'department') {
        const deptUsers = await this.prisma.user.findMany({
          where: { departmentId: actor.departmentId, deletedAt: null },
          select: { id: true },
        });
        userIds = deptUsers.map((u) => u.id);
      } else if (approveScope === 'subtree') {
        const subs = await this.policyService.getSubordinateIds(actor.id, true);
        userIds = [actor.id, ...subs];
      }
    }
    void scope;

    return this.prisma.timeLog.findMany({
      where: {
        deletedAt: null,
        ...(userIds ? { userId: { in: userIds } } : {}),
      },
      orderBy: { startedAt: 'desc' },
      take: 100,
      include: {
        task: { select: { id: true, title: true } },
        user: { select: { id: true, fullName: true } },
      },
    });
  }

  async startTimer(actor: AuthActor, taskId: string) {
    this.policyService.assertPermission(actor, PERMISSIONS.TIME_LOG);
    await this.tasksService.getTask(actor, taskId);

    const active = await this.getActiveTimer(actor);
    if (active) {
      throw new ConflictException(
        `You already have an active timer running on "${active.task.title}". Stop it first.`,
      );
    }

    const nowUtc = new Date();
    const log = await this.prisma.timeLog.create({
      data: {
        taskId,
        userId: actor.id,
        startedAt: nowUtc,
        endedAt: null,
        durationSeconds: 0,
        isManual: false,
        approvalStatus: 'APPROVED',
        createdBy: actor.id,
      },
      include: { task: { select: { id: true, title: true, estimatedMinutes: true } } },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'TIMER_STARTED',
      resourceType: 'time_log',
      resourceId: log.id,
      departmentId: actor.departmentId,
      metadata: { taskId, startedAtUtc: nowUtc.toISOString() },
    });

    return log;
  }

  async stopTimer(actor: AuthActor, stoppedReason = 'USER_STOP') {
    const active = await this.getActiveTimer(actor);
    if (!active) {
      throw new NotFoundException('No active timer running');
    }

    const nowUtc = new Date();
    const durationSeconds = Math.max(
      1,
      Math.round((nowUtc.getTime() - active.startedAt.getTime()) / 1000),
    );

    const updated = await this.prisma.timeLog.update({
      where: { id: active.id },
      data: {
        endedAt: nowUtc,
        durationSeconds,
        stoppedReason,
      },
      include: { task: { select: { id: true, title: true } } },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'TIMER_STOPPED',
      resourceType: 'time_log',
      resourceId: updated.id,
      departmentId: actor.departmentId,
      metadata: { durationSeconds, stoppedReason, endedAtUtc: nowUtc.toISOString() },
    });

    return updated;
  }

  /**
   * Auto-stops timers exceeding shift/idle threshold (default 8h = 480m).
   */
  async autoStopIdleTimers(maxActiveMinutes = 480) {
    const cutoff = new Date(Date.now() - maxActiveMinutes * 60 * 1000);
    const stale = await this.prisma.timeLog.findMany({
      where: { endedAt: null, deletedAt: null, startedAt: { lt: cutoff } },
    });

    const nowUtc = new Date();
    for (const log of stale) {
      const cappedSeconds = maxActiveMinutes * 60;
      await this.prisma.timeLog.update({
        where: { id: log.id },
        data: {
          endedAt: nowUtc,
          durationSeconds: cappedSeconds,
          stoppedReason: 'AUTO_STOP_SHIFT_OR_IDLE',
        },
      });
      await this.auditService.log({
        actorId: log.userId,
        action: 'TIMER_AUTO_STOPPED',
        resourceType: 'time_log',
        resourceId: log.id,
        metadata: { reason: 'AUTO_STOP_SHIFT_OR_IDLE', cappedSeconds },
      });
    }

    return { autoStoppedCount: stale.length };
  }

  async submitManualCorrection(
    actor: AuthActor,
    input: { taskId: string; startedAt: string; endedAt: string; manualReason: string },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.TIME_LOG);
    await this.tasksService.getTask(actor, input.taskId);

    const start = new Date(input.startedAt);
    const end = new Date(input.endedAt);
    if (end <= start) {
      throw new BadRequestException('End time must be after start time (UTC)');
    }
    const durationSeconds = Math.round((end.getTime() - start.getTime()) / 1000);

    const entry = await this.prisma.timeLog.create({
      data: {
        taskId: input.taskId,
        userId: actor.id,
        startedAt: start,
        endedAt: end,
        durationSeconds,
        isManual: true,
        manualReason: input.manualReason,
        approvalStatus: 'PENDING',
        createdBy: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'TIME_CORRECTION_REQUESTED',
      resourceType: 'time_log',
      resourceId: entry.id,
      departmentId: actor.departmentId,
      after: { durationSeconds, manualReason: input.manualReason },
    });

    return entry;
  }

  async reviewManualCorrection(actor: AuthActor, timeLogId: string, approved: boolean) {
    this.policyService.assertPermission(actor, PERMISSIONS.TIME_APPROVE);
    const log = await this.prisma.timeLog.findFirst({
      where: { id: timeLogId, deletedAt: null },
      include: { user: { select: { id: true, departmentId: true } } },
    });
    if (!log) {
      throw new NotFoundException('Time log not found');
    }

    await this.policyService.assertCanAccessUser(actor, PERMISSIONS.TIME_APPROVE, log.user);

    const nextStatus = approved ? 'APPROVED' : 'REJECTED';
    const updated = await this.prisma.timeLog.update({
      where: { id: log.id },
      data: {
        approvalStatus: nextStatus,
        approvedById: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: approved ? 'TIME_CORRECTION_APPROVED' : 'TIME_CORRECTION_REJECTED',
      resourceType: 'time_log',
      resourceId: log.id,
      departmentId: log.user.departmentId,
      before: { approvalStatus: log.approvalStatus },
      after: { approvalStatus: nextStatus },
    });

    return updated;
  }
}
