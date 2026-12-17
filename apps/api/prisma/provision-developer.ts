import { createHash } from 'node:crypto';
import { AccessScope, Prisma, PrismaClient, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { PERMISSIONS, SYSTEM_ROLE_CODES } from '@orgflow/shared';

const prisma = new PrismaClient();
const ROLE_CODE = SYSTEM_ROLE_CODES.DEVELOPER;

async function provisionDeveloper() {
  const email = process.env.DEVELOPER_ACCOUNT_EMAIL?.trim().toLowerCase();
  const password = process.env.DEVELOPER_ACCOUNT_PASSWORD;
  const passwordResetVersion = process.env.DEVELOPER_ACCOUNT_PASSWORD_RESET_VERSION?.trim();

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('DEVELOPER_ACCOUNT_EMAIL must be a valid email address.');
  }
  if (password && password.length < 12) {
    throw new Error('DEVELOPER_ACCOUNT_PASSWORD must be at least 12 characters.');
  }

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

    const role = await tx.role.upsert({
      where: { code: ROLE_CODE },
      update: {
        name: 'Developer',
        description: 'Company-wide application access, including administration and SMTP settings.',
        isSystem: true,
        requires2fa: true,
        deletedAt: null,
      },
      create: {
        code: ROLE_CODE,
        name: 'Developer',
        description: 'Company-wide application access, including administration and SMTP settings.',
        isSystem: true,
        requires2fa: true,
      },
    });

    for (const key of Object.values(PERMISSIONS)) {
      const permissionId = permissionIds.get(key);
      if (!permissionId) continue;
      await tx.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: { scope: AccessScope.company, deletedAt: null },
        create: { roleId: role.id, permissionId, scope: AccessScope.company },
      });
    }

    if (!email || !password) {
      console.info(
        'Developer role is ready. Account creation is waiting for DEVELOPER_ACCOUNT_EMAIL and DEVELOPER_ACCOUNT_PASSWORD.',
      );
      return;
    }

    const department = await tx.department.upsert({
      where: { code: 'RND' },
      update: { deletedAt: null },
      create: { code: 'RND', name: 'Optics, Spectroscopy & AI R&D' },
    });
    const designation = await tx.designation.upsert({
      where: { code: 'DES_DEVELOPER' },
      update: {
        title: 'Software Developer',
        departmentId: department.id,
        level: 5,
        deletedAt: null,
      },
      create: {
        code: 'DES_DEVELOPER',
        title: 'Software Developer',
        departmentId: department.id,
        level: 5,
      },
    });

    const markerKey = `developer_bootstrap_${createHash('sha256').update(email).digest('hex').slice(0, 32)}`;
    const marker = await tx.featureFlag.findUnique({ where: { key: markerKey } });
    const resetMarkerKey = passwordResetVersion
      ? `developer_password_reset_${createHash('sha256')
          .update(`${email}:${passwordResetVersion}`)
          .digest('hex')
          .slice(0, 32)}`
      : undefined;
    const resetMarker = resetMarkerKey
      ? await tx.featureFlag.findUnique({ where: { key: resetMarkerKey } })
      : null;
    const resetPassword = Boolean(resetMarkerKey && !resetMarker?.enabled);
    const existingUser = await tx.user.findUnique({ where: { email } });
    const setInitialPassword =
      !existingUser || !existingUser.passwordHash || !marker?.enabled || resetPassword;
    const passwordHash = setInitialPassword
      ? await argon2.hash(password, { type: argon2.argon2id })
      : undefined;
    const fullName = process.env.DEVELOPER_ACCOUNT_NAME?.trim() || 'Aditya Misal';

    let user;
    if (existingUser) {
      const updateData: Prisma.UserUncheckedUpdateInput = {
        fullName,
        departmentId: department.id,
        designationId: designation.id,
        primaryRoleId: role.id,
        deletedAt: null,
      };
      if (passwordHash) {
        updateData.passwordHash = passwordHash;
      }
      if (setInitialPassword || existingUser.deletedAt) {
        updateData.status = UserStatus.ACTIVE;
        updateData.failedLoginAttempts = 0;
        updateData.lockedUntil = null;
      }
      if (setInitialPassword || existingUser.primaryRoleId !== role.id) {
        updateData.tokenVersion = { increment: 1 };
      }
      user = await tx.user.update({ where: { id: existingUser.id }, data: updateData });
    } else {
      user = await tx.user.create({
        data: {
          email,
          fullName,
          passwordHash: passwordHash!,
          status: UserStatus.ACTIVE,
          departmentId: department.id,
          designationId: designation.id,
          primaryRoleId: role.id,
        },
      });
    }

    await tx.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: { deletedAt: null },
      create: { userId: user.id, roleId: role.id },
    });

    const profile = await tx.employeeProfile.findUnique({ where: { userId: user.id } });
    if (profile) {
      if (profile.deletedAt) {
        await tx.employeeProfile.update({
          where: { userId: user.id },
          data: { deletedAt: null },
        });
      }
    } else {
      await tx.employeeProfile.create({
        data: {
          userId: user.id,
          employeeCode: `DEV-${user.id.replace(/-/g, '').slice(0, 12).toUpperCase()}`,
          joiningDate: new Date(),
        },
      });
      await tx.assignmentHistory.create({
        data: {
          userId: user.id,
          departmentId: department.id,
          designationId: designation.id,
          effectiveFrom: new Date(),
          reason: 'Developer account provisioning',
        },
      });
    }

    await tx.featureFlag.upsert({
      where: { key: markerKey },
      update: { enabled: true, deletedAt: null },
      create: {
        key: markerKey,
        enabled: true,
        description: 'Initial Developer account credentials have been provisioned.',
      },
    });

    if (resetPassword && resetMarkerKey) {
      await tx.featureFlag.upsert({
        where: { key: resetMarkerKey },
        update: { enabled: true, deletedAt: null },
        create: {
          key: resetMarkerKey,
          enabled: true,
          description: 'One-time Developer password reset version has been applied.',
        },
      });
    }

    console.info('Developer account and company-wide permissions are provisioned.');
  });
}

provisionDeveloper()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown provisioning error';
    console.error(`Developer account provisioning failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
