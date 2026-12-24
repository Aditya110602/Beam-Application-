import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserStatus } from '@prisma/client';
import {
  BulkImportUsersInput,
  CreateUserInput,
  PERMISSIONS,
  SYSTEM_ROLE_CODES,
  UpdateUserInput,
} from '@orgflow/shared';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import { generateOpaqueToken, hashOpaqueToken } from '../config/crypto.util';
import { MailService } from '../mail/mail.service';
import { PolicyService } from '../policy/policy.service';
import { PrismaService } from '../prisma/prisma.service';

const ACTIVATION_TTL_MS = 48 * 60 * 60 * 1000;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policyService: PolicyService,
    private readonly auditService: AuditService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {}

  async listAssignableRoles(actor: AuthActor) {
    this.policyService.assertPermission(actor, PERMISSIONS.USER_CREATE);
    const isCeo =
      actor.primaryRoleCode === SYSTEM_ROLE_CODES.CEO ||
      actor.roleCodes.includes(SYSTEM_ROLE_CODES.CEO);
    return this.prisma.role.findMany({
      where: {
        deletedAt: null,
        ...(!isCeo
          ? { code: { notIn: [SYSTEM_ROLE_CODES.CEO, SYSTEM_ROLE_CODES.CTO] } }
          : {}),
      },
      orderBy: { name: 'asc' },
      select: { id: true, code: true, name: true },
    });
  }

  async createUser(actor: AuthActor, input: CreateUserInput) {
    const createScope = this.policyService.assertPermission(actor, PERMISSIONS.USER_CREATE);
    if (createScope !== 'company' && input.departmentId !== actor.departmentId) {
      throw new ForbiddenException('Cannot create users outside your department scope');
    }

    const email = input.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing && !existing.deletedAt) {
      throw new ConflictException('A user with this email already exists');
    }

    const [dept, designation, role] = await Promise.all([
      this.prisma.department.findFirst({ where: { id: input.departmentId, deletedAt: null } }),
      this.prisma.designation.findFirst({ where: { id: input.designationId, deletedAt: null } }),
      this.prisma.role.findFirst({ where: { id: input.primaryRoleId, deletedAt: null } }),
    ]);

    if (!dept || !designation || !role) {
      throw new NotFoundException('Department, designation, or role not found');
    }

    this.policyService.assertCanManageRole(actor, role.code);

    if (input.managerId) {
      const mgr = await this.prisma.user.findFirst({
        where: { id: input.managerId, deletedAt: null },
      });
      if (!mgr) {
        throw new NotFoundException('Manager not found');
      }
      if (createScope !== 'company' && mgr.departmentId !== actor.departmentId) {
        throw new ForbiddenException('Manager must be within your department scope');
      }
    }

    const now = new Date();
    const rawActivationToken = generateOpaqueToken(32);
    const expiresAt = new Date(now.getTime() + ACTIVATION_TTL_MS);
    const employeeCode =
      input.employeeCode?.toUpperCase() ??
      `EMP-${Date.now().toString(36).toUpperCase()}`;

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          fullName: input.fullName,
          passwordHash: null,
          status: UserStatus.PENDING_ACTIVATION,
          departmentId: input.departmentId,
          designationId: input.designationId,
          primaryRoleId: input.primaryRoleId,
          preferredLanguage: input.preferredLanguage,
          createdBy: actor.id,
        },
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

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: input.primaryRoleId,
          createdBy: actor.id,
        },
      });

      await tx.employeeProfile.create({
        data: {
          userId: user.id,
          employeeCode,
          phone: input.phone ?? null,
          joiningDate: now,
          createdBy: actor.id,
        },
      });

      await tx.assignmentHistory.create({
        data: {
          userId: user.id,
          departmentId: input.departmentId,
          designationId: input.designationId,
          effectiveFrom: now,
          reason: 'Initial onboarding assignment',
          createdBy: actor.id,
        },
      });

      if (input.managerId) {
        await tx.reportingLine.create({
          data: {
            subordinateId: user.id,
            managerId: input.managerId,
            validFrom: now,
            isPrimary: true,
            createdBy: actor.id,
          },
        });
      }

      await tx.activationToken.create({
        data: {
          userId: user.id,
          tokenHash: hashOpaqueToken(rawActivationToken),
          purpose: 'ACTIVATION',
          expiresAt,
          createdBy: actor.id,
        },
      });

      return user;
    });

    const webUrl = this.configService.get<string>('WEB_URL') ?? 'http://localhost:3000';
    const mailResult = await this.mailService.queueEmail({
      recipient: createdUser.email,
      template: 'activation',
      createdBy: actor.id,
      variables: {
        fullName: createdUser.fullName,
        activationUrl: `${webUrl}/activate?token=${encodeURIComponent(rawActivationToken)}`,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: createdUser.id,
      departmentId: createdUser.departmentId,
      after: {
        email: createdUser.email,
        roleCode: role.code,
        departmentId: createdUser.departmentId,
        emailQueued: mailResult.queued,
      },
    });

    return {
      user: createdUser,
      emailQueued: mailResult.queued,
      emailLogId: mailResult.emailLogId,
    };
  }

  async resendActivation(actor: AuthActor, targetUserId: string) {
    const targetUser = await this.prisma.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
    });
    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    await this.policyService.assertCanAccessUser(actor, PERMISSIONS.USER_CREATE, targetUser);

    if (targetUser.status !== UserStatus.PENDING_ACTIVATION) {
      throw new ConflictException('User is already activated or deactivated');
    }

    const now = new Date();
    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(now.getTime() + ACTIVATION_TTL_MS);

    await this.prisma.$transaction([
      this.prisma.activationToken.updateMany({
        where: {
          userId: targetUser.id,
          purpose: 'ACTIVATION',
          usedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      }),
      this.prisma.activationToken.create({
        data: {
          userId: targetUser.id,
          tokenHash: hashOpaqueToken(rawToken),
          purpose: 'ACTIVATION',
          expiresAt,
          createdBy: actor.id,
        },
      }),
    ]);

    const webUrl = this.configService.get<string>('WEB_URL') ?? 'http://localhost:3000';
    const mailResult = await this.mailService.queueEmail({
      recipient: targetUser.email,
      template: 'activation',
      createdBy: actor.id,
      variables: {
        fullName: targetUser.fullName,
        activationUrl: `${webUrl}/activate?token=${encodeURIComponent(rawToken)}`,
      },
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'USER_ACTIVATION_RESENT',
      resourceType: 'user',
      resourceId: targetUser.id,
      departmentId: targetUser.departmentId,
      metadata: { emailQueued: mailResult.queued },
    });

    return {
      userId: targetUser.id,
      emailQueued: mailResult.queued,
      emailLogId: mailResult.emailLogId,
    };
  }

  async updateUser(actor: AuthActor, targetUserId: string, input: UpdateUserInput) {
    const updateScope = this.policyService.assertPermission(actor, PERMISSIONS.USER_UPDATE);
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
    });
    if (!target) {
      throw new NotFoundException('User not found');
    }

    await this.policyService.assertCanAccessUser(actor, PERMISSIONS.USER_UPDATE, target);

    const nextDepartmentId = input.departmentId ?? target.departmentId;
    const nextDesignationId = input.designationId ?? target.designationId;

    if (
      updateScope !== 'company' &&
      input.departmentId &&
      input.departmentId !== actor.departmentId
    ) {
      throw new ForbiddenException('Cannot transfer users across departments');
    }

    const isTransfer =
      nextDepartmentId !== target.departmentId || nextDesignationId !== target.designationId;

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      if (isTransfer) {
        await tx.assignmentHistory.updateMany({
          where: { userId: target.id, effectiveTo: null, deletedAt: null },
          data: { effectiveTo: now },
        });
        await tx.assignmentHistory.create({
          data: {
            userId: target.id,
            departmentId: nextDepartmentId,
            designationId: nextDesignationId,
            effectiveFrom: now,
            reason: input.transferReason ?? 'Department/designation transfer',
            createdBy: actor.id,
          },
        });
      }

      if (input.phone !== undefined) {
        await tx.employeeProfile.updateMany({
          where: { userId: target.id, deletedAt: null },
          data: { phone: input.phone },
        });
      }

      return tx.user.update({
        where: { id: target.id },
        data: {
          ...(input.fullName ? { fullName: input.fullName } : {}),
          ...(input.preferredLanguage ? { preferredLanguage: input.preferredLanguage } : {}),
          departmentId: nextDepartmentId,
          designationId: nextDesignationId,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          status: true,
          departmentId: true,
          designationId: true,
          primaryRoleId: true,
          department: { select: { id: true, code: true, name: true } },
          designation: { select: { id: true, code: true, title: true } },
          primaryRole: { select: { id: true, code: true, name: true } },
        },
      });
    });

    await this.auditService.log({
      actorId: actor.id,
      action: isTransfer ? 'USER_TRANSFERRED' : 'USER_UPDATED',
      resourceType: 'user',
      resourceId: target.id,
      departmentId: nextDepartmentId,
      before: {
        departmentId: target.departmentId,
        designationId: target.designationId,
        fullName: target.fullName,
      },
      after: {
        departmentId: nextDepartmentId,
        designationId: nextDesignationId,
        fullName: updated.fullName,
      },
    });

    return updated;
  }

  async getAssignmentHistory(actor: AuthActor, targetUserId: string) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
      select: { id: true, departmentId: true },
    });
    if (!target) {
      throw new NotFoundException('User not found');
    }

    await this.policyService.assertCanAccessUser(actor, PERMISSIONS.USER_VIEW, target);

    return this.prisma.assignmentHistory.findMany({
      where: { userId: target.id, deletedAt: null },
      orderBy: { effectiveFrom: 'desc' },
      include: {
        department: { select: { id: true, code: true, name: true } },
        designation: { select: { id: true, code: true, title: true } },
      },
    });
  }

  async bulkImportUsers(actor: AuthActor, input: BulkImportUsersInput) {
    this.policyService.assertPermission(actor, PERMISSIONS.USER_CREATE);

    const [depts, designations, roles] = await Promise.all([
      this.prisma.department.findMany({ where: { deletedAt: null } }),
      this.prisma.designation.findMany({ where: { deletedAt: null } }),
      this.prisma.role.findMany({ where: { deletedAt: null } }),
    ]);

    const deptByCode = new Map(depts.map((d) => [d.code.toUpperCase(), d]));
    const desByCode = new Map(designations.map((d) => [d.code.toUpperCase(), d]));
    const roleByCode = new Map(roles.map((r) => [r.code.toUpperCase(), r]));

    const created: Array<{ email: string; fullName: string; emailQueued: boolean }> = [];
    const errors: Array<{ row: number; email: string; reason: string }> = [];

    for (let i = 0; i < input.rows.length; i++) {
      const row = input.rows[i];
      const dept = deptByCode.get(row.departmentCode.toUpperCase());
      const des = desByCode.get(row.designationCode.toUpperCase());
      const role = roleByCode.get(row.roleCode.toUpperCase());

      if (!dept || !des || !role) {
        errors.push({
          row: i + 1,
          email: row.email,
          reason: 'Unknown departmentCode, designationCode, or roleCode',
        });
        continue;
      }

      try {
        const res = await this.createUser(actor, {
          email: row.email,
          fullName: row.fullName,
          departmentId: dept.id,
          designationId: des.id,
          primaryRoleId: role.id,
          employeeCode: row.employeeCode,
          phone: row.phone,
          preferredLanguage: 'en',
        });
        created.push({
          email: res.user.email,
          fullName: res.user.fullName,
          emailQueued: res.emailQueued,
        });
      } catch (err) {
        errors.push({
          row: i + 1,
          email: row.email,
          reason: err instanceof Error ? err.message : 'Import failed',
        });
      }
    }

    await this.auditService.log({
      actorId: actor.id,
      action: 'USERS_BULK_IMPORTED',
      resourceType: 'user',
      departmentId: actor.departmentId,
      metadata: { attempted: input.rows.length, created: created.length, failed: errors.length },
    });

    return {
      attempted: input.rows.length,
      createdCount: created.length,
      failedCount: errors.length,
      created,
      errors,
    };
  }
}
