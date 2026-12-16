import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TaskStatus } from '@prisma/client';
import {
  CreateTaskInput,
  PERMISSIONS,
  UpdateTaskInput,
} from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { MailService } from '../mail/mail.service';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

const ALLOWED_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  CREATED: ['ASSIGNED', 'IN_PROGRESS'],
  ASSIGNED: ['IN_PROGRESS', 'REVIEW', 'REJECTED'],
  IN_PROGRESS: ['REVIEW', 'DONE', 'REJECTED'],
  REVIEW: ['DONE', 'REJECTED', 'IN_PROGRESS'],
  DONE: ['REJECTED'],
  REJECTED: ['IN_PROGRESS', 'ASSIGNED'],
};

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
    private readonly mailService: MailService,
  ) {}

  async buildTaskScopeWhere(actor: AuthActor): Promise<Prisma.TaskWhereInput> {
    const scope = this.policyService.assertPermission(actor, PERMISSIONS.TASK_VIEW);
    const base: Prisma.TaskWhereInput = { deletedAt: null };

    switch (scope) {
      case 'company':
        return base;
      case 'department':
        return {
          ...base,
          OR: [
            { assignee: { departmentId: actor.departmentId, deletedAt: null } },
            { assigner: { departmentId: actor.departmentId, deletedAt: null } },
          ],
        };
      case 'subtree': {
        const subIds = await this.policyService.getSubordinateIds(actor.id, true);
        const ids = [actor.id, ...subIds];
        return {
          ...base,
          OR: [{ assigneeId: { in: ids } }, { assignerId: actor.id }],
        };
      }
      case 'direct_reports': {
        const directIds = await this.policyService.getSubordinateIds(actor.id, false);
        const ids = [actor.id, ...directIds];
        return {
          ...base,
          OR: [{ assigneeId: { in: ids } }, { assignerId: actor.id }],
        };
      }
      case 'self':
      default:
        return { ...base, assigneeId: actor.id };
    }
  }

  async listTasks(
    actor: AuthActor,
    filters?: { status?: TaskStatus; projectId?: string; assigneeId?: string },
  ) {
    const scopeWhere = await this.buildTaskScopeWhere(actor);
    const tasks = await this.prisma.task.findMany({
      where: {
        ...scopeWhere,
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.projectId ? { projectId: filters.projectId } : {}),
        ...(filters?.assigneeId ? { assigneeId: filters.assigneeId } : {}),
      },
      orderBy: [{ deadline: 'asc' }, { createdAt: 'desc' }],
      take: 200,
      include: {
        assignee: { select: { id: true, fullName: true, email: true, departmentId: true } },
        assigner: { select: { id: true, fullName: true, email: true } },
        project: { select: { id: true, code: true, name: true } },
        sprint: { select: { id: true, name: true } },
        productionLine: { select: { id: true, code: true, name: true } },
        timeLogs: {
          where: { deletedAt: null, approvalStatus: 'APPROVED' },
          select: { durationSeconds: true },
        },
        _count: { select: { comments: true } },
      },
    });

    return tasks.map((t) => {
      const loggedSeconds = t.timeLogs.reduce((acc, l) => acc + l.durationSeconds, 0);
      const loggedMinutes = Math.round((loggedSeconds / 60) * 10) / 10;
      const varianceMinutes = Math.round((loggedMinutes - t.estimatedMinutes) * 10) / 10;
      const { timeLogs: _tl, ...rest } = t;
      return {
        ...rest,
        loggedMinutes,
        varianceMinutes,
      };
    });
  }

  async getTask(actor: AuthActor, taskId: string) {
    const scopeWhere = await this.buildTaskScopeWhere(actor);
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, ...scopeWhere },
      include: {
        assignee: { select: { id: true, fullName: true, email: true, departmentId: true } },
        assigner: { select: { id: true, fullName: true, email: true } },
        comments: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { id: true, fullName: true } } },
        },
        timeLogs: {
          where: { deletedAt: null },
          orderBy: { startedAt: 'desc' },
        },
        evaluations: {
          where: { deletedAt: null },
        },
      },
    });
    if (!task) {
      throw new NotFoundException('Task not found or outside your scope');
    }
    return task;
  }

  async createTask(actor: AuthActor, input: CreateTaskInput) {
    this.policyService.assertPermission(actor, PERMISSIONS.TASK_CREATE);

    let assigneeEmail: string | null = null;
    let assigneeName: string | null = null;

    if (input.assigneeId) {
      this.policyService.assertPermission(actor, PERMISSIONS.TASK_ASSIGN);
      const assignee = await this.prisma.user.findFirst({
        where: { id: input.assigneeId, deletedAt: null },
      });
      if (!assignee) {
        throw new NotFoundException('Assignee not found');
      }
      await this.policyService.assertCanAccessUser(actor, PERMISSIONS.TASK_ASSIGN, assignee);
      assigneeEmail = assignee.email;
      assigneeName = assignee.fullName;
    }

    const task = await this.prisma.task.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        projectId: input.projectId ?? null,
        sprintId: input.sprintId ?? null,
        productionLineId: input.productionLineId ?? null,
        assigneeId: input.assigneeId ?? null,
        assignerId: actor.id,
        priority: input.priority,
        difficulty: input.difficulty,
        estimatedMinutes: input.estimatedMinutes,
        deadline: input.deadline ? new Date(input.deadline) : null,
        status: input.assigneeId ? TaskStatus.ASSIGNED : TaskStatus.CREATED,
        createdBy: actor.id,
      },
      include: {
        assignee: { select: { id: true, fullName: true, email: true } },
        assigner: { select: { id: true, fullName: true, email: true } },
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'TASK_CREATED',
      resourceType: 'task',
      resourceId: task.id,
      departmentId: actor.departmentId,
      after: { title: task.title, assigneeId: task.assigneeId, status: task.status },
    });

    if (assigneeEmail && assigneeName) {
      await this.mailService.queueEmail({
        recipient: assigneeEmail,
        template: 'task_assigned',
        createdBy: actor.id,
        variables: {
          fullName: assigneeName,
          taskTitle: task.title,
          assignerName: actor.fullName,
          priority: task.priority,
          deadline: task.deadline ? task.deadline.toISOString() : 'No deadline',
        },
      });
    }

    return task;
  }

  async updateTask(actor: AuthActor, taskId: string, input: UpdateTaskInput) {
    const existing = await this.getTask(actor, taskId);

    // Operators/Engineers with only TASK_VIEW can update status on their own assigned task
    const isSelfAssignee = existing.assigneeId === actor.id;
    const canAssign = this.policyService.hasPermission(actor, PERMISSIONS.TASK_ASSIGN);

    if (!canAssign && !isSelfAssignee) {
      throw new ForbiddenException('Only assignees or managers can update this task');
    }

    if (input.assigneeId !== undefined && input.assigneeId !== existing.assigneeId) {
      this.policyService.assertPermission(actor, PERMISSIONS.TASK_ASSIGN);
      if (input.assigneeId) {
        const assignee = await this.prisma.user.findFirst({
          where: { id: input.assigneeId, deletedAt: null },
        });
        if (!assignee) throw new NotFoundException('Assignee not found');
        await this.policyService.assertCanAccessUser(actor, PERMISSIONS.TASK_ASSIGN, assignee);
      }
    }

    if (input.status && input.status !== existing.status) {
      const allowed = ALLOWED_TRANSITIONS[existing.status] ?? [];
      if (!allowed.includes(input.status)) {
        throw new BadRequestException(
          `Invalid status transition from ${existing.status} to ${input.status}`,
        );
      }
    }

    const nextStatus = input.status ?? existing.status;
    const isRework = input.status === TaskStatus.REJECTED && existing.status !== TaskStatus.REJECTED;
    const isCompleted = input.status === TaskStatus.DONE && existing.status !== TaskStatus.DONE;

    // Optimistic locking check on version
    const result = await this.prisma.task.updateMany({
      where: { id: taskId, version: input.version, deletedAt: null },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.difficulty !== undefined ? { difficulty: input.difficulty } : {}),
        ...(input.estimatedMinutes !== undefined
          ? { estimatedMinutes: input.estimatedMinutes }
          : {}),
        ...(input.deadline !== undefined
          ? { deadline: input.deadline ? new Date(input.deadline) : null }
          : {}),
        status: nextStatus,
        ...(isCompleted ? { completedAt: new Date() } : {}),
        ...(isRework ? { reworkCount: { increment: 1 } } : {}),
        version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      throw new ConflictException(
        'This task was updated by someone else. Please refresh and try again.',
      );
    }

    const updated = await this.getTask(actor, taskId);

    await this.auditService.log({
      actorId: actor.id,
      action: 'TASK_UPDATED',
      resourceType: 'task',
      resourceId: taskId,
      departmentId: actor.departmentId,
      before: { status: existing.status, version: existing.version },
      after: { status: updated.status, version: updated.version },
    });

    return updated;
  }

  async addComment(actor: AuthActor, taskId: string, body: string) {
    await this.getTask(actor, taskId);
    const comment = await this.prisma.taskComment.create({
      data: {
        taskId,
        authorId: actor.id,
        body,
        createdBy: actor.id,
      },
      include: { author: { select: { id: true, fullName: true } } },
    });
    return comment;
  }

  async softDeleteTask(actor: AuthActor, taskId: string) {
    this.policyService.assertPermission(actor, PERMISSIONS.TASK_CREATE);
    await this.getTask(actor, taskId);
    await this.prisma.task.update({
      where: { id: taskId },
      data: this.prisma.softDeleteData(actor.id),
    });
    await this.auditService.log({
      actorId: actor.id,
      action: 'TASK_SOFT_DELETED',
      resourceType: 'task',
      resourceId: taskId,
      departmentId: actor.departmentId,
    });
    return { deleted: true, id: taskId };
  }
}
