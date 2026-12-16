import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UpdateRolePermissionsInput } from '@orgflow/shared';
import Redis from 'ioredis';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
    private readonly configService: ConfigService,
  ) {}

  async listRoles() {
    return this.prisma.role.findMany({
      where: { deletedAt: null },
      orderBy: { code: 'asc' },
      include: {
        rolePermissions: {
          where: { deletedAt: null },
          include: {
            permission: {
              select: { id: true, key: true, module: true, description: true },
            },
          },
        },
      },
    });
  }

  async listPermissions() {
    return this.prisma.permission.findMany({
      where: { deletedAt: null },
      orderBy: [{ module: 'asc' }, { key: 'asc' }],
    });
  }

  async updateRolePermissions(
    actor: AuthActor,
    roleId: string,
    input: UpdateRolePermissionsInput,
  ) {
    const role = await this.prisma.role.findFirst({
      where: { id: roleId, deletedAt: null },
    });
    if (!role) {
      throw new NotFoundException('Role not found');
    }

    this.policyService.assertCanManageRole(actor, role.code);

    const before = await this.prisma.rolePermission.findMany({
      where: { roleId, deletedAt: null },
      select: { permissionId: true, scope: true },
    });

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.updateMany({
        where: { roleId, deletedAt: null },
        data: { deletedAt: now, deletedBy: actor.id },
      });

      for (const grant of input.grants) {
        await tx.rolePermission.upsert({
          where: {
            roleId_permissionId: { roleId, permissionId: grant.permissionId },
          },
          update: {
            scope: grant.scope,
            deletedAt: null,
            deletedBy: null,
          },
          create: {
            roleId,
            permissionId: grant.permissionId,
            scope: grant.scope,
            createdBy: actor.id,
          },
        });
      }
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'ROLE_PERMISSION_UPDATED',
      resourceType: 'role',
      resourceId: roleId,
      departmentId: actor.departmentId,
      before,
      after: input.grants,
    });

    return this.prisma.role.findFirst({
      where: { id: roleId },
      include: {
        rolePermissions: {
          where: { deletedAt: null },
          include: { permission: true },
        },
      },
    });
  }

  async listFeatureFlags() {
    return this.prisma.featureFlag.findMany({
      where: { deletedAt: null },
      orderBy: { key: 'asc' },
    });
  }

  async setFeatureFlag(actor: AuthActor, key: string, enabled: boolean) {
    const existing = await this.prisma.featureFlag.findFirst({
      where: { key, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException(`Feature flag "${key}" not found`);
    }

    const updated = await this.prisma.featureFlag.update({
      where: { id: existing.id },
      data: { enabled },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'FEATURE_FLAG_UPDATED',
      resourceType: 'feature_flag',
      resourceId: existing.id,
      departmentId: actor.departmentId,
      before: { key, enabled: existing.enabled },
      after: { key, enabled },
    });

    return updated;
  }

  async getSystemHealth() {
    let database = 'up';
    let redis = 'up';

    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }

    const redisUrl = this.configService.get<string>('REDIS_URL') ?? 'redis://localhost:6379';
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
    });
    try {
      await client.connect();
      if ((await client.ping()) !== 'PONG') redis = 'down';
    } catch {
      redis = 'down';
    } finally {
      client.disconnect();
    }

    const [activeUsers, pendingUsers, activeSessions, queuedEmails, failedEmails] =
      await Promise.all([
        this.prisma.user.count({ where: { status: 'ACTIVE', deletedAt: null } }),
        this.prisma.user.count({ where: { status: 'PENDING_ACTIVATION', deletedAt: null } }),
        this.prisma.session.count({
          where: { revokedAt: null, deletedAt: null, expiresAt: { gt: new Date() } },
        }),
        this.prisma.emailLog.count({ where: { status: 'QUEUED', deletedAt: null } }),
        this.prisma.emailLog.count({ where: { status: 'FAILED', deletedAt: null } }),
      ]);

    return {
      status: database === 'up' && redis === 'up' ? 'ok' : 'degraded',
      timestampUtc: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      services: { database, redis },
      metrics: {
        activeUsers,
        pendingUsers,
        activeSessions,
        queuedEmails,
        failedEmails,
      },
    };
  }
}
