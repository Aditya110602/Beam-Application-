import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PERMISSIONS } from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class RndService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
  ) {}

  async getWorkspace(actor: AuthActor) {
    const scope = this.policyService.assertPermission(actor, PERMISSIONS.RND_PROJECT_VIEW);
    const deptFilter = scope === 'company' ? {} : { departmentId: actor.departmentId };

    const projects = await this.prisma.project.findMany({
      where: { deletedAt: null, ...deptFilter },
      orderBy: { createdAt: 'desc' },
      include: {
        sprints: {
          where: { deletedAt: null },
          orderBy: { startDate: 'asc' },
        },
        tasks: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          include: {
            assignee: { select: { id: true, fullName: true } },
            timeLogs: {
              where: { deletedAt: null, approvalStatus: 'APPROVED' },
              select: { durationSeconds: true },
            },
            evaluations: { where: { deletedAt: null } },
          },
        },
      },
    });

    const workloadMap = new Map<
      string,
      { userId: string; fullName: string; taskCount: number; estimatedMinutes: number; loggedMinutes: number }
    >();

    const formattedProjects = projects.map((p) => ({
      ...p,
      tasks: p.tasks.map((t) => {
        const loggedMinutes = Math.round(
          t.timeLogs.reduce((s, l) => s + l.durationSeconds, 0) / 60,
        );
        if (t.assignee) {
          const cur = workloadMap.get(t.assignee.id) ?? {
            userId: t.assignee.id,
            fullName: t.assignee.fullName,
            taskCount: 0,
            estimatedMinutes: 0,
            loggedMinutes: 0,
          };
          cur.taskCount += 1;
          cur.estimatedMinutes += t.estimatedMinutes;
          cur.loggedMinutes += loggedMinutes;
          workloadMap.set(t.assignee.id, cur);
        }
        const { timeLogs: _tl, ...rest } = t;
        return { ...rest, loggedMinutes };
      }),
    }));

    return {
      projects: formattedProjects,
      workload: Array.from(workloadMap.values()),
    };
  }

  async createProject(
    actor: AuthActor,
    input: { code: string; name: string; description?: string; targetDate?: string | null },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.RND_PROJECT_MANAGE);
    const project = await this.prisma.project.create({
      data: {
        code: input.code.toUpperCase(),
        name: input.name,
        description: input.description ?? null,
        departmentId: actor.departmentId,
        startDate: new Date(),
        targetDate: input.targetDate ? new Date(input.targetDate) : null,
        createdBy: actor.id,
      },
    });
    await this.auditService.log({
      actorId: actor.id,
      action: 'RND_PROJECT_CREATED',
      resourceType: 'project',
      resourceId: project.id,
      departmentId: actor.departmentId,
      after: project,
    });
    return project;
  }

  async createSprint(
    actor: AuthActor,
    input: { projectId: string; name: string; goal?: string; startDate: string; endDate: string },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.RND_PROJECT_MANAGE);
    const project = await this.prisma.project.findFirst({
      where: { id: input.projectId, deletedAt: null },
    });
    if (!project) throw new NotFoundException('Project not found');
    const scope = this.policyService.getScope(actor, PERMISSIONS.RND_PROJECT_MANAGE);
    if (scope !== 'company' && project.departmentId !== actor.departmentId) {
      throw new ForbiddenException('Cross-department sprint creation denied');
    }

    return this.prisma.sprint.create({
      data: {
        projectId: input.projectId,
        name: input.name,
        goal: input.goal ?? null,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
        status: 'ACTIVE',
        createdBy: actor.id,
      },
    });
  }

  async evaluateTask(
    actor: AuthActor,
    input: {
      taskId: string;
      qualityScore: number;
      timelinessScore: number;
      innovationScore: number;
      comments?: string;
    },
  ) {
    this.policyService.assertPermission(actor, PERMISSIONS.TASK_EVALUATE);
    const task = await this.prisma.task.findFirst({
      where: { id: input.taskId, deletedAt: null },
      include: { assignee: { select: { id: true, departmentId: true } } },
    });
    if (!task || !task.assignee) {
      throw new NotFoundException('Task or assignee not found');
    }

    await this.policyService.assertCanAccessUser(actor, PERMISSIONS.TASK_EVALUATE, task.assignee);

    const overallRating =
      Math.round(((input.qualityScore + input.timelinessScore + input.innovationScore) / 3) * 100) /
      100;

    const evaluation = await this.prisma.evaluation.create({
      data: {
        taskId: task.id,
        userId: task.assignee.id,
        evaluatorId: actor.id,
        qualityScore: input.qualityScore,
        timelinessScore: input.timelinessScore,
        innovationScore: input.innovationScore,
        overallRating,
        comments: input.comments ?? null,
        createdBy: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'TASK_EVALUATED',
      resourceType: 'evaluation',
      resourceId: evaluation.id,
      departmentId: task.assignee.departmentId,
      after: { taskId: task.id, overallRating },
    });

    return evaluation;
  }
}
