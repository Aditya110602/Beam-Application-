import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntryInput {
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  departmentId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Append-only audit log writer. Never exposes update or delete operations.
   */
  async log(entry: AuditEntryInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        actorId: entry.actorId ?? null,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId ?? null,
        departmentId: entry.departmentId ?? null,
        ipAddress: entry.ipAddress ?? null,
        userAgent: entry.userAgent ?? null,
        beforeJson:
          entry.before !== undefined ? (entry.before as Prisma.InputJsonValue) : Prisma.JsonNull,
        afterJson:
          entry.after !== undefined ? (entry.after as Prisma.InputJsonValue) : Prisma.JsonNull,
        metadataJson:
          entry.metadata !== undefined ? (entry.metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
        createdBy: entry.actorId ?? null,
      },
    });
  }

  async findScoped(params: {
    departmentId?: string;
    action?: string;
    resourceType?: string;
    actorId?: string;
    limit?: number;
  }) {
    const take = Math.min(Math.max(params.limit ?? 50, 1), 200);
    return this.prisma.auditLog.findMany({
      where: {
        deletedAt: null,
        ...(params.departmentId ? { departmentId: params.departmentId } : {}),
        ...(params.action ? { action: params.action } : {}),
        ...(params.resourceType ? { resourceType: params.resourceType } : {}),
        ...(params.actorId ? { actorId: params.actorId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
      include: {
        actor: {
          select: {
            id: true,
            email: true,
            fullName: true,
          },
        },
      },
    });
  }
}
