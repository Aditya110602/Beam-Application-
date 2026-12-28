import { createHash } from 'node:crypto';
import { PrismaClient, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { MANDATORY_2FA_ROLE_CODES, PERMISSIONS, SYSTEM_ROLE_CODES } from '@orgflow/shared';
import { ROLE_PERMISSION_MATRIX } from './system-roles';

const prisma = new PrismaClient();

function getBootstrapCredentials() {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const fullName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Ritesh Rameshchandra Kothari';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Set BOOTSTRAP_ADMIN_EMAIL to the real initial administrator email address.');
  }
  if (!password || password.length < 12) {
    throw new Error('Set BOOTSTRAP_ADMIN_PASSWORD to a password with at least 12 characters.');
  }
  if (fullName.length < 2 || fullName.length > 160) {
    throw new Error('BOOTSTRAP_ADMIN_NAME must contain between 2 and 160 characters.');
  }

  return { email, password, fullName };
}

async function bootstrapOrganization() {
  const { email, password, fullName } = getBootstrapCredentials();

  await prisma.$transaction(async (tx) => {
    const permissionIds = new Map<string, string>();
    for (const key of Object.values(PERMISSIONS)) {
      const permission = await tx.permission.upsert({
        where: { key },
        update: { module: key.split('.')[0], deletedAt: null },
        create: {
          key,
          module: key.split('.')[0],
          description: `Permission to ${key.replace('.', ' ')}`,
        },
      });
      permissionIds.set(key, permission.id);
    }

    const roleIds = new Map<string, string>();
    for (const [code, grants] of Object.entries(ROLE_PERMISSION_MATRIX)) {
      const role = await tx.role.upsert({
        where: { code },
        update: {
          name: code.replace(/_/g, ' '),
          isSystem: true,
          requires2fa: MANDATORY_2FA_ROLE_CODES.has(code),
          deletedAt: null,
        },
        create: {
          code,
          name: code.replace(/_/g, ' '),
          description: `System role ${code}`,
          isSystem: true,
          requires2fa: MANDATORY_2FA_ROLE_CODES.has(code),
        },
      });
      roleIds.set(code, role.id);

      for (const grant of grants) {
        const permissionId = permissionIds.get(grant.permission);
        if (!permissionId) continue;
        await tx.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId } },
          update: { scope: grant.scope, deletedAt: null },
          create: { roleId: role.id, permissionId, scope: grant.scope },
        });
      }
    }

    const ceoRoleId = roleIds.get(SYSTEM_ROLE_CODES.CEO);
    if (!ceoRoleId) throw new Error('The CEO role is missing from the system role definitions.');

    const department = await tx.department.upsert({
      where: { code: 'EXEC' },
      update: { name: 'Leadership', deletedAt: null },
      create: { code: 'EXEC', name: 'Leadership' },
    });
    const designation = await tx.designation.upsert({
      where: { code: 'DES_CEO' },
      update: {
        title: 'CEO & Director',
        departmentId: department.id,
        level: 10,
        deletedAt: null,
      },
      create: {
        code: 'DES_CEO',
        title: 'CEO & Director',
        departmentId: department.id,
        level: 10,
      },
    });

    const existingAdmin = await tx.user.findFirst({
      where: {
        deletedAt: null,
        primaryRole: { is: { code: SYSTEM_ROLE_CODES.CEO } },
      },
      select: { id: true, email: true },
    });
    if (existingAdmin && existingAdmin.email !== email) {
      throw new Error(
        'An initial CEO account already exists. Keep BOOTSTRAP_ADMIN_EMAIL unchanged; use account recovery to change access.',
      );
    }

    const existingUser = await tx.user.findUnique({
      where: { email },
      select: {
        id: true,
        deletedAt: true,
        status: true,
        primaryRole: { select: { code: true } },
        profile: { select: { id: true } },
      },
    });
    if (existingUser) {
      if (existingUser.deletedAt || existingUser.primaryRole.code !== SYSTEM_ROLE_CODES.CEO) {
        throw new Error('The bootstrap email already belongs to a non-CEO or deleted account.');
      }
      if (existingUser.status !== UserStatus.ACTIVE) {
        throw new Error('The existing CEO account is not active. Use account recovery instead of bootstrap.');
      }

      await tx.userRole.upsert({
        where: { userId_roleId: { userId: existingUser.id, roleId: ceoRoleId } },
        update: { deletedAt: null },
        create: { userId: existingUser.id, roleId: ceoRoleId },
      });
      if (!existingUser.profile) {
        const employeeSuffix = createHash('sha256').update(email).digest('hex').slice(0, 10).toUpperCase();
        await tx.employeeProfile.create({
          data: {
            userId: existingUser.id,
            employeeCode: `CEO-${employeeSuffix}`,
            joiningDate: new Date(),
          },
        });
      }
      console.info('Initial CEO account already exists. Existing credentials were left unchanged.');
      return;
    }

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const employeeSuffix = createHash('sha256').update(email).digest('hex').slice(0, 10).toUpperCase();
    const user = await tx.user.create({
      data: {
        email,
        passwordHash,
        fullName,
        status: UserStatus.ACTIVE,
        departmentId: department.id,
        designationId: designation.id,
        primaryRoleId: ceoRoleId,
        userRoles: { create: { roleId: ceoRoleId } },
        profile: {
          create: {
            employeeCode: `CEO-${employeeSuffix}`,
            joiningDate: new Date(),
          },
        },
      },
    });
    await tx.assignmentHistory.create({
      data: {
        userId: user.id,
        departmentId: department.id,
        designationId: designation.id,
        reason: 'Initial organization administrator setup',
      },
    });

    console.info('Created the initial CEO account and system permissions.');
  });
}

bootstrapOrganization()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown bootstrap error';
    console.error(`Organization bootstrap failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
