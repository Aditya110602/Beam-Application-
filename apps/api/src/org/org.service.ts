import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { PERMISSIONS } from '@orgflow/shared';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { AuthActor } from '../common/types/auth-context';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

export const updateUserRoleSchema = z.object({
  roleId: z.string().uuid(),
});

@Injectable()
export class OrgService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
    private readonly authService: AuthService,
  ) {}

  async listScopedUsers(actor: AuthActor) {
    const where = await this.policyService.buildUserScopeWhere(actor, PERMISSIONS.USER_VIEW);
    return this.prisma.user.findMany({
      where,
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        email: true,
        fullName: true,
        status: true,
        departmentId: true,
        designationId: true,
        primaryRoleId: true,
        createdAt: true,
        department: { select: { id: true, code: true, name: true } },
        designation: { select: { id: true, code: true, title: true } },
        primaryRole: { select: { id: true, code: true, name: true } },
      },
    });
  }

  async getUserById(actor: AuthActor, targetUserId: string) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
      select: {
        id: true,
        email: true,
        fullName: true,
        status: true,
        departmentId: true,
        designationId: true,
        primaryRoleId: true,
        createdAt: true,
        department: { select: { id: true, code: true, name: true } },
        designation: { select: { id: true, code: true, title: true } },
        primaryRole: { select: { id: true, code: true, name: true } },
      },
    });
    if (!target) {
      throw new NotFoundException('User not found');
    }

    await this.policyService.assertCanAccessUser(actor, PERMISSIONS.USER_VIEW, target);
    return target;
  }

  async listDepartments() {
    return this.prisma.department.findMany({
      where: { deletedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  async createDepartment(
    actor: AuthActor,
    input: { code: string; name: string; description?: string; parentDepartmentId?: string | null },
  ) {
    const existing = await this.prisma.department.findUnique({ where: { code: input.code } });
    if (existing && !existing.deletedAt) {
      throw new ConflictException(`Department code ${input.code} already exists`);
    }

    const dept = await this.prisma.department.create({
      data: {
        code: input.code,
        name: input.name,
        description: input.description ?? null,
        parentDepartmentId: input.parentDepartmentId ?? null,
        createdBy: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'ORG_DEPARTMENT_CREATED',
      resourceType: 'department',
      resourceId: dept.id,
      departmentId: actor.departmentId,
      after: dept,
    });

    return dept;
  }

  async listDesignations(departmentId?: string) {
    return this.prisma.designation.findMany({
      where: {
        deletedAt: null,
        ...(departmentId ? { departmentId } : {}),
      },
      orderBy: [{ level: 'desc' }, { title: 'asc' }],
    });
  }

  async createDesignation(
    actor: AuthActor,
    input: { code: string; title: string; departmentId: string; level: number },
  ) {
    const dept = await this.prisma.department.findFirst({
      where: { id: input.departmentId, deletedAt: null },
    });
    if (!dept) {
      throw new NotFoundException('Department not found');
    }

    const designation = await this.prisma.designation.create({
      data: {
        code: input.code,
        title: input.title,
        departmentId: input.departmentId,
        level: input.level,
        createdBy: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'ORG_DESIGNATION_CREATED',
      resourceType: 'designation',
      resourceId: designation.id,
      departmentId: input.departmentId,
      after: designation,
    });

    return designation;
  }

  async createReportingLine(
    actor: AuthActor,
    input: {
      subordinateId: string;
      managerId: string;
      validFrom?: string;
      validTo?: string | null;
      isPrimary?: boolean;
    },
  ) {
    const [sub, mgr] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: input.subordinateId, deletedAt: null } }),
      this.prisma.user.findFirst({ where: { id: input.managerId, deletedAt: null } }),
    ]);

    if (!sub || !mgr) {
      throw new NotFoundException('Subordinate or manager user not found');
    }

    await this.policyService.assertCanAccessUser(actor, PERMISSIONS.REPORTING_MANAGE, sub);
    await this.policyService.assertNoReportingCycle(input.subordinateId, input.managerId);

    const line = await this.prisma.reportingLine.create({
      data: {
        subordinateId: input.subordinateId,
        managerId: input.managerId,
        validFrom: input.validFrom ? new Date(input.validFrom) : new Date(),
        validTo: input.validTo ? new Date(input.validTo) : null,
        isPrimary: input.isPrimary ?? true,
        createdBy: actor.id,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'ORG_REPORTING_LINE_CREATED',
      resourceType: 'reporting_line',
      resourceId: line.id,
      departmentId: sub.departmentId,
      after: line,
    });

    return line;
  }

  async changeUserRole(actor: AuthActor, targetUserId: string, roleId: string) {
    const [targetUser, targetRole] = await Promise.all([
      this.prisma.user.findFirst({
        where: { id: targetUserId, deletedAt: null },
        include: { primaryRole: true },
      }),
      this.prisma.role.findFirst({
        where: { id: roleId, deletedAt: null },
      }),
    ]);

    if (!targetUser || !targetRole) {
      throw new NotFoundException('User or role not found');
    }

    this.policyService.assertCanManageRole(actor, targetUser.primaryRole.code, targetUserId);
    this.policyService.assertCanManageRole(actor, targetRole.code, targetUserId);

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: {
        primaryRoleId: roleId,
        tokenVersion: { increment: 1 },
      },
      select: {
        id: true,
        email: true,
        primaryRoleId: true,
        primaryRole: { select: { code: true, name: true } },
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'USER_ROLE_CHANGED',
      resourceType: 'user',
      resourceId: targetUserId,
      departmentId: targetUser.departmentId,
      before: { roleCode: targetUser.primaryRole.code },
      after: { roleCode: targetRole.code },
    });

    return updated;
  }

  async deactivateUser(actor: AuthActor, targetUserId: string) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
      include: { primaryRole: true },
    });
    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    await this.policyService.assertCanAccessUser(actor, PERMISSIONS.USER_DEACTIVATE, targetUser);
    this.policyService.assertCanManageRole(actor, targetUser.primaryRole.code, targetUserId);

    await this.prisma.user.update({
      where: { id: targetUserId },
      data: {
        status: UserStatus.DEACTIVATED,
      },
    });

    await this.authService.revokeAllUserSessions(targetUserId, actor.id, 'USER_DEACTIVATED');

    return { id: targetUserId, status: UserStatus.DEACTIVATED };
  }
}
