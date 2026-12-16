import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PERMISSIONS } from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

export interface PerformanceWeights {
  onTime: number;
  quality: number;
  efficiency: number;
  managerRating: number;
}

export const DEFAULT_PERFORMANCE_WEIGHTS: PerformanceWeights = {
  onTime: 0.35,
  quality: 0.25,
  efficiency: 0.25,
  managerRating: 0.15,
};

@Injectable()
export class PerformanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Pure deterministic score calculator. Never divides by zero and returns
   * hasEnoughData=false ("Not enough data") when completedTaskCount < 5.
   */
  computeScoreFromMetrics(
    completedTasks: Array<{
      difficulty: number;
      estimatedMinutes: number;
      loggedMinutes: number;
      deadline: Date | null;
      completedAt: Date | null;
      reworkCount: number;
      evalRatings: number[];
    }>,
    weights: PerformanceWeights = DEFAULT_PERFORMANCE_WEIGHTS,
  ) {
    const count = completedTasks.length;
    if (count < 5) {
      return {
        completedTaskCount: count,
        hasEnoughData: false,
        totalScore: null,
        onTimeScore: null,
        qualityScore: null,
        efficiencyScore: null,
        managerRatingScore: null,
        breakdown: {
          message: `Not enough data (${count}/5 completed tasks required)`,
        },
      };
    }

    const tasksWithDeadline = completedTasks.filter((t) => t.deadline && t.completedAt);
    const onTimeCount = tasksWithDeadline.filter(
      (t) => t.completedAt!.getTime() <= t.deadline!.getTime(),
    ).length;
    const onTimeScore =
      tasksWithDeadline.length > 0 ? (onTimeCount / tasksWithDeadline.length) * 100 : 100;

    const totalReworks = completedTasks.reduce((acc, t) => acc + Math.max(0, t.reworkCount), 0);
    const qualityScore = Math.max(0, 100 - (totalReworks / count) * 25);

    let weightedEst = 0;
    let weightedActual = 0;
    for (const t of completedTasks) {
      const diff = Math.max(1, Math.min(5, t.difficulty));
      weightedEst += diff * Math.max(1, t.estimatedMinutes);
      weightedActual += diff * Math.max(1, t.loggedMinutes);
    }
    const efficiencyRatio = weightedActual > 0 ? weightedEst / weightedActual : 1;
    const efficiencyScore = Math.min(100, Math.max(0, efficiencyRatio * 100));

    const allRatings = completedTasks.flatMap((t) => t.evalRatings);
    const managerRatingScore =
      allRatings.length > 0
        ? Math.min(
            100,
            (allRatings.reduce((a, b) => a + b, 0) / allRatings.length) * 10,
          )
        : 80;

    const totalScore =
      onTimeScore * weights.onTime +
      qualityScore * weights.quality +
      efficiencyScore * weights.efficiency +
      managerRatingScore * weights.managerRating;

    const round2 = (n: number) => Math.round(n * 100) / 100;

    return {
      completedTaskCount: count,
      hasEnoughData: true,
      totalScore: round2(totalScore),
      onTimeScore: round2(onTimeScore),
      qualityScore: round2(qualityScore),
      efficiencyScore: round2(efficiencyScore),
      managerRatingScore: round2(managerRatingScore),
      breakdown: {
        completedTaskCount: count,
        onTimeTasks: onTimeCount,
        deadlineTrackedTasks: tasksWithDeadline.length,
        totalReworks,
        weightedEstimatedMinutes: weightedEst,
        weightedLoggedMinutes: weightedActual,
        evaluationCount: allRatings.length,
      },
    };
  }

  /**
   * Nightly snapshot builder into performance_snapshots (never computed live on dashboards).
   */
  async runNightlySnapshotJob(periodStart: Date, periodEnd: Date, actorId?: string) {
    const activeUsers = await this.prisma.user.findMany({
      where: { status: 'ACTIVE', deletedAt: null },
      select: { id: true },
    });

    let updatedCount = 0;
    for (const u of activeUsers) {
      const tasks = await this.prisma.task.findMany({
        where: {
          assigneeId: u.id,
          status: 'DONE',
          deletedAt: null,
          completedAt: { gte: periodStart, lte: periodEnd },
        },
        include: {
          timeLogs: {
            where: { deletedAt: null, approvalStatus: 'APPROVED' },
            select: { durationSeconds: true },
          },
          evaluations: {
            where: { deletedAt: null },
            select: { overallRating: true },
          },
        },
      });

      const computed = this.computeScoreFromMetrics(
        tasks.map((t) => ({
          difficulty: t.difficulty,
          estimatedMinutes: t.estimatedMinutes,
          loggedMinutes: Math.round(
            t.timeLogs.reduce((acc, l) => acc + l.durationSeconds, 0) / 60,
          ),
          deadline: t.deadline,
          completedAt: t.completedAt,
          reworkCount: t.reworkCount,
          evalRatings: t.evaluations.map((e) => Number(e.overallRating)),
        })),
      );

      await this.prisma.performanceSnapshot.upsert({
        where: {
          userId_periodStart_periodEnd: {
            userId: u.id,
            periodStart,
            periodEnd,
          },
        },
        update: {
          completedTaskCount: computed.completedTaskCount,
          hasEnoughData: computed.hasEnoughData,
          totalScore: computed.totalScore,
          onTimeScore: computed.onTimeScore,
          qualityScore: computed.qualityScore,
          efficiencyScore: computed.efficiencyScore,
          managerRatingScore: computed.managerRatingScore,
          weightsJson: DEFAULT_PERFORMANCE_WEIGHTS as unknown as Prisma.InputJsonValue,
          breakdownJson: computed.breakdown as Prisma.InputJsonValue,
        },
        create: {
          userId: u.id,
          periodStart,
          periodEnd,
          completedTaskCount: computed.completedTaskCount,
          hasEnoughData: computed.hasEnoughData,
          totalScore: computed.totalScore,
          onTimeScore: computed.onTimeScore,
          qualityScore: computed.qualityScore,
          efficiencyScore: computed.efficiencyScore,
          managerRatingScore: computed.managerRatingScore,
          weightsJson: DEFAULT_PERFORMANCE_WEIGHTS as unknown as Prisma.InputJsonValue,
          breakdownJson: computed.breakdown as Prisma.InputJsonValue,
          createdBy: actorId ?? null,
        },
      });
      updatedCount++;
    }

    return { snapshotsUpdated: updatedCount };
  }

  async listScopedSnapshots(actor: AuthActor) {
    const userWhere = await this.policyService.buildUserScopeWhere(
      actor,
      PERMISSIONS.PERFORMANCE_VIEW,
    );
    return this.prisma.performanceSnapshot.findMany({
      where: {
        deletedAt: null,
        user: userWhere,
      },
      orderBy: { periodEnd: 'desc' },
      take: 100,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            department: { select: { code: true, name: true } },
          },
        },
        disputes: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  }

  async submitDispute(actor: AuthActor, snapshotId: string, reason: string) {
    this.policyService.assertPermission(actor, PERMISSIONS.PERFORMANCE_DISPUTE);
    const snapshot = await this.prisma.performanceSnapshot.findFirst({
      where: { id: snapshotId, deletedAt: null },
    });
    if (!snapshot) throw new NotFoundException('Performance snapshot not found');
    if (snapshot.userId !== actor.id) {
      throw new ForbiddenException('You can only submit disputes for your own score');
    }

    const dispute = await this.prisma.scoreDispute.create({
      data: {
        snapshotId,
        userId: actor.id,
        reason,
        createdBy: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'PERFORMANCE_DISPUTE_SUBMITTED',
      resourceType: 'score_dispute',
      resourceId: dispute.id,
      departmentId: actor.departmentId,
      after: { snapshotId, reason },
    });

    return dispute;
  }

  async addManagerContext(actor: AuthActor, snapshotId: string, managerContext: string) {
    this.policyService.assertPermission(actor, PERMISSIONS.PERFORMANCE_CONTEXT);
    const snapshot = await this.prisma.performanceSnapshot.findFirst({
      where: { id: snapshotId, deletedAt: null },
      include: { user: { select: { id: true, departmentId: true } } },
    });
    if (!snapshot) throw new NotFoundException('Performance snapshot not found');

    await this.policyService.assertCanAccessUser(
      actor,
      PERMISSIONS.PERFORMANCE_CONTEXT,
      snapshot.user,
    );

    const updated = await this.prisma.performanceSnapshot.update({
      where: { id: snapshotId },
      data: { managerContext },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'PERFORMANCE_CONTEXT_ADDED',
      resourceType: 'performance_snapshot',
      resourceId: snapshotId,
      departmentId: snapshot.user.departmentId,
      after: { managerContext },
    });

    return updated;
  }

  async getOptInTeamLeaderboard(actor: AuthActor) {
    return this.prisma.performanceSnapshot.findMany({
      where: {
        deletedAt: null,
        hasEnoughData: true,
        user: {
          departmentId: actor.departmentId,
          deletedAt: null,
          profile: { optInLeaderboard: true, deletedAt: null },
        },
      },
      orderBy: { totalScore: 'desc' },
      take: 20,
      include: {
        user: { select: { id: true, fullName: true } },
      },
    });
  }
}
