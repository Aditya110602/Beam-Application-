import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  AccessScope,
  PermissionKey,
  SCOPE_RANK,
  SYSTEM_ROLE_CODES,
} from '@orgflow/shared';
import { AuthActor } from '../common/types/auth-context';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PolicyService {
  constructor(private readonly prisma: PrismaService) {}

  getScope(actor: AuthActor, permission: PermissionKey | string): AccessScope | null {
    return actor.grants[permission] ?? null;
  }

  hasPermission(
    actor: AuthActor,
    permission: PermissionKey | string,
    minScope: AccessScope = 'self',
  ): boolean {
    const scope = this.getScope(actor, permission);
    if (!scope) return false;
    return SCOPE_RANK[scope] >= SCOPE_RANK[minScope];
  }

  assertPermission(
    actor: AuthActor,
    permission: PermissionKey | string,
    minScope: AccessScope = 'self',
  ): AccessScope {
    const scope = this.getScope(actor, permission);
    if (!scope || SCOPE_RANK[scope] < SCOPE_RANK[minScope]) {
      throw new ForbiddenException(`Missing required permission: ${permission}`);
    }
    return scope;
  }

  /**
   * Resolves all active direct reports or transitive subtree user IDs for a manager.
   */
  async getSubordinateIds(managerId: string, recursive: boolean): Promise<string[]> {
    const now = new Date();
    const activeLines = await this.prisma.reportingLine.findMany({
      where: {
        deletedAt: null,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
      select: {
        managerId: true,
        subordinateId: true,
      },
    });

    const childrenByManager = new Map<string, string[]>();
    for (const line of activeLines) {
      const list = childrenByManager.get(line.managerId) ?? [];
      list.push(line.subordinateId);
      childrenByManager.set(line.managerId, list);
    }

    if (!recursive) {
      return childrenByManager.get(managerId) ?? [];
    }

    const visited = new Set<string>();
    const queue = [...(childrenByManager.get(managerId) ?? [])];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (visited.has(current) || current === managerId) continue;
      visited.add(current);
      const next = childrenByManager.get(current) ?? [];
      for (const child of next) {
        if (!visited.has(child)) {
          queue.push(child);
        }
      }
    }
    return Array.from(visited);
  }

  /**
   * Central query-scoping helper for User queries.
   * Every scoped user query must pass through this helper.
   */
  async buildUserScopeWhere(
    actor: AuthActor,
    permission: PermissionKey | string,
  ): Promise<Prisma.UserWhereInput> {
    const scope = this.assertPermission(actor, permission);
    const base: Prisma.UserWhereInput = { deletedAt: null };

    switch (scope) {
      case 'company':
        return base;
      case 'department':
        return { ...base, departmentId: actor.departmentId };
      case 'subtree': {
        const subtreeIds = await this.getSubordinateIds(actor.id, true);
        return {
          ...base,
          departmentId: actor.departmentId,
          id: { in: [actor.id, ...subtreeIds] },
        };
      }
      case 'direct_reports': {
        const directIds = await this.getSubordinateIds(actor.id, false);
        return {
          ...base,
          departmentId: actor.departmentId,
          id: { in: [actor.id, ...directIds] },
        };
      }
      case 'self':
      default:
        return { ...base, id: actor.id };
    }
  }

  /**
   * Verifies that `actor` can access `targetUser` under `permission`.
   * Enforces scope + department boundary strictly.
   */
  async assertCanAccessUser(
    actor: AuthActor,
    permission: PermissionKey | string,
    targetUser: { id: string; departmentId: string },
  ): Promise<void> {
    const scope = this.assertPermission(actor, permission);

    if (scope === 'company') {
      return;
    }

    if (targetUser.departmentId !== actor.departmentId) {
      throw new ForbiddenException('Cross-department access is denied');
    }

    if (scope === 'department') {
      return;
    }

    if (targetUser.id === actor.id) {
      return;
    }

    if (scope === 'direct_reports') {
      const direct = await this.getSubordinateIds(actor.id, false);
      if (!direct.includes(targetUser.id)) {
        throw new ForbiddenException('Target user is outside direct reports scope');
      }
      return;
    }

    if (scope === 'subtree') {
      const subtree = await this.getSubordinateIds(actor.id, true);
      if (!subtree.includes(targetUser.id)) {
        throw new ForbiddenException('Target user is outside reporting subtree');
      }
      return;
    }

    throw new ForbiddenException('Access denied outside self scope');
  }

  /**
   * Enforces:
   * - No self-promotion / self-role-modification
   * - Only CEO can create or modify CEO/CTO roles
   */
  assertCanManageRole(
    actor: AuthActor,
    targetRoleCode: string,
    targetUserId?: string,
  ): void {
    if (targetUserId && targetUserId === actor.id) {
      throw new ForbiddenException('Self-promotion or self-role modification is prohibited');
    }

    const isPrivilegedRole =
      targetRoleCode === SYSTEM_ROLE_CODES.CEO || targetRoleCode === SYSTEM_ROLE_CODES.CTO;
    const actorIsCeo =
      actor.primaryRoleCode === SYSTEM_ROLE_CODES.CEO ||
      actor.roleCodes.includes(SYSTEM_ROLE_CODES.CEO);

    if (isPrivilegedRole && !actorIsCeo) {
      throw new ForbiddenException('Only the CEO can assign or modify CEO/CTO roles');
    }
  }

  /**
   * Rejects direct self-reporting and any reporting-line cycle.
   */
  async assertNoReportingCycle(subordinateId: string, managerId: string): Promise<void> {
    if (subordinateId === managerId) {
      throw new BadRequestException('A user cannot report to themselves');
    }

    const now = new Date();
    const activeLines = await this.prisma.reportingLine.findMany({
      where: {
        deletedAt: null,
        validFrom: { lte: now },
        OR: [{ validTo: null }, { validTo: { gt: now } }],
      },
      select: {
        subordinateId: true,
        managerId: true,
      },
    });

    const managersBySub = new Map<string, string[]>();
    for (const line of activeLines) {
      const list = managersBySub.get(line.subordinateId) ?? [];
      list.push(line.managerId);
      managersBySub.set(line.subordinateId, list);
    }

    const visited = new Set<string>();
    const queue: string[] = [managerId];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === subordinateId) {
        throw new BadRequestException(
          'Reporting line rejected: this assignment would create a reporting cycle',
        );
      }
      if (visited.has(current)) continue;
      visited.add(current);
      const upperManagers = managersBySub.get(current) ?? [];
      for (const m of upperManagers) {
        if (!visited.has(m)) {
          queue.push(m);
        }
      }
    }
  }
}
