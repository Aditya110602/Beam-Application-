import {
  PrismaClient,
  AccessScope,
  UserStatus,
  TaskPriority,
  TaskStatus,
  ProductionLineStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import { PERMISSIONS, SYSTEM_ROLE_CODES, MANDATORY_2FA_ROLE_CODES } from '@orgflow/shared';
import { encryptSensitiveField } from '../src/config/crypto.util';

const prisma = new PrismaClient();

function getSeedDemoPassword(): string {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password || password.length < 12) {
    throw new Error('SEED_DEMO_PASSWORD must be set to at least 12 characters before seeding.');
  }
  return password;
}
const DEMO_PASSWORD = getSeedDemoPassword();
const ENCRYPTION_KEY =
  process.env.APP_ENCRYPTION_KEY ??
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

type RoleGrant = { permission: string; scope: AccessScope };

const ROLE_PERMISSION_MATRIX: Record<string, RoleGrant[]> = {
  [SYSTEM_ROLE_CODES.CEO]: Object.values(PERMISSIONS).map((permission) => ({
    permission,
    scope: 'company' as AccessScope,
  })),

  [SYSTEM_ROLE_CODES.CTO]: [
    { permission: PERMISSIONS.USER_VIEW, scope: 'department' },
    { permission: PERMISSIONS.USER_CREATE, scope: 'department' },
    { permission: PERMISSIONS.USER_UPDATE, scope: 'department' },
    { permission: PERMISSIONS.REPORTING_MANAGE, scope: 'department' },
    { permission: PERMISSIONS.AUDIT_VIEW, scope: 'department' },
    { permission: PERMISSIONS.TASK_VIEW, scope: 'department' },
    { permission: PERMISSIONS.TASK_CREATE, scope: 'department' },
    { permission: PERMISSIONS.TASK_ASSIGN, scope: 'department' },
    { permission: PERMISSIONS.TASK_EVALUATE, scope: 'department' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.TIME_APPROVE, scope: 'department' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'department' },
    { permission: PERMISSIONS.PERFORMANCE_CONTEXT, scope: 'department' },
    { permission: PERMISSIONS.RND_PROJECT_VIEW, scope: 'department' },
    { permission: PERMISSIONS.RND_PROJECT_MANAGE, scope: 'department' },
    { permission: PERMISSIONS.REPORT_VIEW, scope: 'department' },
    { permission: PERMISSIONS.REPORT_EXPORT, scope: 'department' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'department' },
  ],

  [SYSTEM_ROLE_CODES.DEVELOPER]: Object.values(PERMISSIONS).map((permission) => ({
    permission,
    scope: 'company' as AccessScope,
  })),

  [SYSTEM_ROLE_CODES.RND_HEAD]: [
    { permission: PERMISSIONS.USER_VIEW, scope: 'department' },
    { permission: PERMISSIONS.TASK_VIEW, scope: 'department' },
    { permission: PERMISSIONS.TASK_CREATE, scope: 'department' },
    { permission: PERMISSIONS.TASK_ASSIGN, scope: 'department' },
    { permission: PERMISSIONS.TASK_EVALUATE, scope: 'department' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.TIME_APPROVE, scope: 'department' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'department' },
    { permission: PERMISSIONS.PERFORMANCE_CONTEXT, scope: 'department' },
    { permission: PERMISSIONS.RND_PROJECT_VIEW, scope: 'department' },
    { permission: PERMISSIONS.RND_PROJECT_MANAGE, scope: 'department' },
    { permission: PERMISSIONS.REPORT_VIEW, scope: 'department' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'department' },
  ],

  [SYSTEM_ROLE_CODES.RND_TEAM_LEAD]: [
    { permission: PERMISSIONS.USER_VIEW, scope: 'subtree' },
    { permission: PERMISSIONS.TASK_VIEW, scope: 'subtree' },
    { permission: PERMISSIONS.TASK_CREATE, scope: 'subtree' },
    { permission: PERMISSIONS.TASK_ASSIGN, scope: 'subtree' },
    { permission: PERMISSIONS.TASK_EVALUATE, scope: 'subtree' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.TIME_APPROVE, scope: 'subtree' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'subtree' },
    { permission: PERMISSIONS.PERFORMANCE_CONTEXT, scope: 'subtree' },
    { permission: PERMISSIONS.RND_PROJECT_VIEW, scope: 'department' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'subtree' },
  ],

  [SYSTEM_ROLE_CODES.RND_ENGINEER]: [
    { permission: PERMISSIONS.TASK_VIEW, scope: 'self' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_DISPUTE, scope: 'self' },
    { permission: PERMISSIONS.RND_PROJECT_VIEW, scope: 'department' },
    { permission: PERMISSIONS.ATTENDANCE_VIEW, scope: 'self' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'self' },
  ],

  [SYSTEM_ROLE_CODES.PRODUCTION_MANAGER]: [
    { permission: PERMISSIONS.USER_VIEW, scope: 'department' },
    { permission: PERMISSIONS.USER_CREATE, scope: 'department' },
    { permission: PERMISSIONS.REPORTING_MANAGE, scope: 'department' },
    { permission: PERMISSIONS.TASK_VIEW, scope: 'department' },
    { permission: PERMISSIONS.TASK_CREATE, scope: 'department' },
    { permission: PERMISSIONS.TASK_ASSIGN, scope: 'department' },
    { permission: PERMISSIONS.TASK_EVALUATE, scope: 'department' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.TIME_APPROVE, scope: 'department' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'department' },
    { permission: PERMISSIONS.PERFORMANCE_CONTEXT, scope: 'department' },
    { permission: PERMISSIONS.PRODUCTION_VIEW, scope: 'department' },
    { permission: PERMISSIONS.PRODUCTION_MANAGE, scope: 'department' },
    { permission: PERMISSIONS.QUALITY_INSPECT, scope: 'department' },
    { permission: PERMISSIONS.ATTENDANCE_VIEW, scope: 'department' },
    { permission: PERMISSIONS.REPORT_VIEW, scope: 'department' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'department' },
  ],

  [SYSTEM_ROLE_CODES.LINE_IN_CHARGE]: [
    { permission: PERMISSIONS.USER_VIEW, scope: 'subtree' },
    { permission: PERMISSIONS.TASK_VIEW, scope: 'subtree' },
    { permission: PERMISSIONS.TASK_CREATE, scope: 'subtree' },
    { permission: PERMISSIONS.TASK_ASSIGN, scope: 'subtree' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.TIME_APPROVE, scope: 'subtree' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'subtree' },
    { permission: PERMISSIONS.PERFORMANCE_CONTEXT, scope: 'subtree' },
    { permission: PERMISSIONS.PRODUCTION_VIEW, scope: 'subtree' },
    { permission: PERMISSIONS.PRODUCTION_MANAGE, scope: 'subtree' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'subtree' },
  ],

  [SYSTEM_ROLE_CODES.OPERATOR]: [
    { permission: PERMISSIONS.TASK_VIEW, scope: 'self' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_DISPUTE, scope: 'self' },
    { permission: PERMISSIONS.PRODUCTION_VIEW, scope: 'self' },
    { permission: PERMISSIONS.ATTENDANCE_VIEW, scope: 'self' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'self' },
  ],

  [SYSTEM_ROLE_CODES.QC_INSPECTOR]: [
    { permission: PERMISSIONS.TASK_VIEW, scope: 'self' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_DISPUTE, scope: 'self' },
    { permission: PERMISSIONS.PRODUCTION_VIEW, scope: 'department' },
    { permission: PERMISSIONS.QUALITY_INSPECT, scope: 'department' },
    { permission: PERMISSIONS.QUALITY_MANAGE, scope: 'department' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'department' },
  ],

  [SYSTEM_ROLE_CODES.OPERATIONS_MANAGER]: [
    { permission: PERMISSIONS.USER_VIEW, scope: 'department' },
    { permission: PERMISSIONS.USER_CREATE, scope: 'department' },
    { permission: PERMISSIONS.TASK_VIEW, scope: 'department' },
    { permission: PERMISSIONS.TASK_CREATE, scope: 'department' },
    { permission: PERMISSIONS.TASK_ASSIGN, scope: 'department' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.TIME_APPROVE, scope: 'department' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'department' },
    { permission: PERMISSIONS.OPERATIONS_VIEW, scope: 'department' },
    { permission: PERMISSIONS.OPERATIONS_MANAGE, scope: 'department' },
    { permission: PERMISSIONS.REPORT_VIEW, scope: 'department' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'department' },
  ],

  [SYSTEM_ROLE_CODES.HR_MANAGER]: [
    { permission: PERMISSIONS.USER_VIEW, scope: 'company' },
    { permission: PERMISSIONS.USER_CREATE, scope: 'company' },
    { permission: PERMISSIONS.USER_UPDATE, scope: 'company' },
    { permission: PERMISSIONS.USER_DEACTIVATE, scope: 'company' },
    { permission: PERMISSIONS.REPORTING_MANAGE, scope: 'company' },
    { permission: PERMISSIONS.TASK_VIEW, scope: 'department' },
    { permission: PERMISSIONS.TASK_ASSIGN, scope: 'department' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'company' },
    { permission: PERMISSIONS.HR_VIEW, scope: 'company' },
    { permission: PERMISSIONS.HR_MANAGE, scope: 'company' },
    { permission: PERMISSIONS.ATTENDANCE_VIEW, scope: 'company' },
    { permission: PERMISSIONS.LEAVE_MANAGE, scope: 'company' },
    { permission: PERMISSIONS.REPORT_VIEW, scope: 'company' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'company' },
  ],

  [SYSTEM_ROLE_CODES.ACCOUNTS_MANAGER]: [
    { permission: PERMISSIONS.TASK_VIEW, scope: 'department' },
    { permission: PERMISSIONS.TASK_ASSIGN, scope: 'department' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'department' },
    { permission: PERMISSIONS.ACCOUNTS_VIEW, scope: 'company' },
    { permission: PERMISSIONS.ACCOUNTS_MANAGE, scope: 'company' },
    { permission: PERMISSIONS.PAYROLL_VIEW, scope: 'company' },
    { permission: PERMISSIONS.PAYROLL_PROCESS, scope: 'company' },
    { permission: PERMISSIONS.REPORT_VIEW, scope: 'company' },
    { permission: PERMISSIONS.REPORT_EXPORT, scope: 'company' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'company' },
  ],

  [SYSTEM_ROLE_CODES.ACCOUNTANT]: [
    { permission: PERMISSIONS.TASK_VIEW, scope: 'self' },
    { permission: PERMISSIONS.TIME_LOG, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_VIEW, scope: 'self' },
    { permission: PERMISSIONS.PERFORMANCE_DISPUTE, scope: 'self' },
    { permission: PERMISSIONS.ACCOUNTS_VIEW, scope: 'company' },
    { permission: PERMISSIONS.ACCOUNTS_MANAGE, scope: 'company' },
    { permission: PERMISSIONS.PAYROLL_VIEW, scope: 'company' },
    { permission: PERMISSIONS.AI_QUERY, scope: 'self' },
  ],
};

async function main() {
  console.log('Seeding BeamOptics Scientific Pvt. Ltd. database...');

  // 1. Permissions
  const permissionMap = new Map<string, string>();
  for (const key of Object.values(PERMISSIONS)) {
    const moduleName = key.split('.')[0];
    const perm = await prisma.permission.upsert({
      where: { key },
      update: { module: moduleName, deletedAt: null },
      create: {
        key,
        module: moduleName,
        description: `Permission to ${key.replace('.', ' ')}`,
      },
    });
    permissionMap.set(key, perm.id);
  }

  // 2. Roles & RolePermissions
  const roleMap = new Map<string, string>();
  for (const [code, grants] of Object.entries(ROLE_PERMISSION_MATRIX)) {
    const role = await prisma.role.upsert({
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
    roleMap.set(code, role.id);

    for (const grant of grants) {
      const permissionId = permissionMap.get(grant.permission);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId } },
        update: { scope: grant.scope, deletedAt: null },
        create: { roleId: role.id, permissionId, scope: grant.scope },
      });
    }
  }

  // 3. BeamOptics Departments (Pune Bhosari HQ & CBD Belapur Technical Center)
  const execDept = await prisma.department.upsert({
    where: { code: 'EXEC' },
    update: { name: 'Board & Executive (Bhosari, Pune)', deletedAt: null },
    create: {
      code: 'EXEC',
      name: 'Board & Executive (Bhosari, Pune)',
      description: 'Directors & Corporate Governance (CIN: U23100PN2023PTC225170)',
    },
  });
  const rndDept = await prisma.department.upsert({
    where: { code: 'RND' },
    update: {
      name: 'Optics, Spectroscopy & AI R&D',
      parentDepartmentId: execDept.id,
      deletedAt: null,
    },
    create: {
      code: 'RND',
      name: 'Optics, Spectroscopy & AI R&D',
      description: 'FTIR Photonics, Optical Sensor Design & AI Calibration (CBD Belapur / Pune)',
      parentDepartmentId: execDept.id,
    },
  });
  const prodDept = await prisma.department.upsert({
    where: { code: 'PROD' },
    update: {
      name: 'Instrument Manufacturing & ISO 13485 QC',
      parentDepartmentId: execDept.id,
      deletedAt: null,
    },
    create: {
      code: 'PROD',
      name: 'Instrument Manufacturing & ISO 13485 QC',
      description: 'Bhosari Industrial Estate Assembly & Quality Control',
      parentDepartmentId: execDept.id,
    },
  });
  const opsDept = await prisma.department.upsert({
    where: { code: 'OPS' },
    update: { name: 'Supply Chain & Optics Procurement', parentDepartmentId: execDept.id, deletedAt: null },
    create: {
      code: 'OPS',
      name: 'Supply Chain & Optics Procurement',
      description: 'Component Sourcing, Inventory & Field Dispatch',
      parentDepartmentId: execDept.id,
    },
  });
  const hrDept = await prisma.department.upsert({
    where: { code: 'HR' },
    update: { name: 'People Operations & HR', parentDepartmentId: execDept.id, deletedAt: null },
    create: {
      code: 'HR',
      name: 'People Operations & HR',
      description: 'Talent Onboarding, Attendance & Leave',
      parentDepartmentId: execDept.id,
    },
  });
  const accountsDept = await prisma.department.upsert({
    where: { code: 'ACCOUNTS' },
    update: { name: 'Accounts, Finance & Compliance', parentDepartmentId: execDept.id, deletedAt: null },
    create: {
      code: 'ACCOUNTS',
      name: 'Accounts, Finance & Compliance',
      description: 'Invoicing, Expenses, Payroll & RoC Compliance',
      parentDepartmentId: execDept.id,
    },
  });

  // 4. Designations
  const designationSpecs = [
    { code: 'DES_CEO', title: 'Director', departmentId: execDept.id, level: 10 },
    { code: 'DES_CTO', title: 'Director & Chief Technology Officer (Optics R&D)', departmentId: rndDept.id, level: 9 },
    { code: 'DES_RND_LEAD', title: 'Lead Photonics & Embedded Engineer', departmentId: rndDept.id, level: 6 },
    { code: 'DES_RND_ENG', title: 'Spectroscopy & Firmware Engineer', departmentId: rndDept.id, level: 4 },
    { code: 'DES_PROD_MGR', title: 'Manufacturing & Assembly Manager', departmentId: prodDept.id, level: 7 },
    { code: 'DES_LINE_IC', title: 'Instrument Line In-charge', departmentId: prodDept.id, level: 5 },
    { code: 'DES_OPERATOR', title: 'Precision Assembly Technician', departmentId: prodDept.id, level: 2 },
    { code: 'DES_QC_INSP', title: 'ISO 13485 QC Inspector', departmentId: prodDept.id, level: 4 },
    { code: 'DES_OPS_MGR', title: 'Supply Chain & Operations Manager', departmentId: opsDept.id, level: 7 },
    { code: 'DES_HR_MGR', title: 'HR Manager', departmentId: hrDept.id, level: 7 },
    { code: 'DES_ACC_MGR', title: 'Accounts & Finance Manager', departmentId: accountsDept.id, level: 7 },
    { code: 'DES_ACCOUNTANT', title: 'Senior Accountant', departmentId: accountsDept.id, level: 5 },
  ];

  const desMap = new Map<string, string>();
  for (const d of designationSpecs) {
    const row = await prisma.designation.upsert({
      where: { code: d.code },
      update: { title: d.title, departmentId: d.departmentId, level: d.level, deletedAt: null },
      create: d,
    });
    desMap.set(d.code, row.id);
  }

  // 5. Seed director accounts; the Developer account is provisioned separately from secret env vars.
  const passwordHash = await argon2.hash(DEMO_PASSWORD, { type: argon2.argon2id });

  const userSpecs = [
    {
      email: 'ritesh@beamoptics.in',
      fullName: 'Ritesh Rameshchandra Kothari',
      employeeCode: 'BO-0001',
      deptId: execDept.id,
      desCode: 'DES_CEO',
      roleCode: SYSTEM_ROLE_CODES.CEO,
      salary: '3600000',
    },
    {
      email: 'ashutosh@beamoptics.in',
      fullName: 'Aashutosh Ramshanker Sharma',
      employeeCode: 'BO-0002',
      deptId: rndDept.id,
      desCode: 'DES_CTO',
      roleCode: SYSTEM_ROLE_CODES.CTO,
      salary: '3400000',
    },
  ];

  const userMap = new Map<string, string>();
  for (const u of userSpecs) {
    const roleId = roleMap.get(u.roleCode)!;
    const designationId = desMap.get(u.desCode)!;
    const existingByCode = await prisma.employeeProfile.findUnique({
      where: { employeeCode: u.employeeCode },
      select: { userId: true },
    });

    const userData = {
      email: u.email,
      fullName: u.fullName,
      departmentId: u.deptId,
      designationId,
      primaryRoleId: roleId,
      status: UserStatus.ACTIVE,
      deletedAt: null,
    };
    const existingUser = existingByCode
      ? await prisma.user.findUnique({ where: { id: existingByCode.userId } })
      : null;
    const user = existingUser
      ? await prisma.user.update({ where: { id: existingUser.id }, data: userData })
      : await prisma.user.upsert({
          where: { email: u.email },
          update: userData,
          create: {
            ...userData,
            passwordHash,
          totpEnabled: false,
          totpSecretEncrypted: null,
          },
        });
    userMap.set(u.email, user.id);

    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId } },
      update: { deletedAt: null },
      create: { userId: user.id, roleId },
    });

    if (existingByCode && existingByCode.userId !== user.id) {
      await prisma.employeeProfile.upsert({
        where: { userId: user.id },
        update: { deletedAt: null },
        create: {
          userId: user.id,
          employeeCode: `${u.employeeCode}-B`,
          joiningDate: new Date('2023-10-25T00:00:00.000Z'),
          salaryEncrypted: encryptSensitiveField(u.salary, ENCRYPTION_KEY),
          bankAccountEncrypted: encryptSensitiveField(`ACCT-${u.employeeCode}`, ENCRYPTION_KEY),
        },
      });
    } else {
      await prisma.employeeProfile.upsert({
        where: { userId: user.id },
        update: {
          employeeCode: u.employeeCode,
          salaryEncrypted: encryptSensitiveField(u.salary, ENCRYPTION_KEY),
          bankAccountEncrypted: encryptSensitiveField(`ACCT-${u.employeeCode}`, ENCRYPTION_KEY),
          deletedAt: null,
        },
        create: {
          userId: user.id,
          employeeCode: u.employeeCode,
          joiningDate: new Date('2023-10-25T00:00:00.000Z'),
          salaryEncrypted: encryptSensitiveField(u.salary, ENCRYPTION_KEY),
          bankAccountEncrypted: encryptSensitiveField(`ACCT-${u.employeeCode}`, ENCRYPTION_KEY),
        },
      });
    }
  }

  const retainedUserIds = [...userMap.values()];
  const removedUsers = await prisma.user.findMany({
    where: { id: { notIn: retainedUserIds }, deletedAt: null },
    select: { id: true },
  });
  const removedUserIds = removedUsers.map((user) => user.id);
  if (removedUserIds.length > 0) {
    const removedAt = new Date();
    await prisma.$transaction([
      prisma.user.updateMany({
        where: { id: { in: removedUserIds } },
        data: {
          status: UserStatus.DEACTIVATED,
          deletedAt: removedAt,
          tokenVersion: { increment: 1 },
          totpEnabled: false,
          totpSecretEncrypted: null,
        },
      }),
      prisma.session.updateMany({
        where: { userId: { in: removedUserIds }, revokedAt: null },
        data: { revokedAt: removedAt },
      }),
      prisma.activationToken.updateMany({
        where: { userId: { in: removedUserIds }, usedAt: null, revokedAt: null },
        data: { revokedAt: removedAt },
      }),
      prisma.userRole.updateMany({
        where: { userId: { in: removedUserIds }, deletedAt: null },
        data: { deletedAt: removedAt },
      }),
      prisma.employeeProfile.updateMany({
        where: { userId: { in: removedUserIds }, deletedAt: null },
        data: { deletedAt: removedAt },
      }),
      prisma.reportingLine.updateMany({
        where: {
          deletedAt: null,
          OR: [
            { subordinateId: { in: removedUserIds } },
            { managerId: { in: removedUserIds } },
          ],
        },
        data: { deletedAt: removedAt },
      }),
      prisma.assignmentHistory.updateMany({
        where: { userId: { in: removedUserIds }, effectiveTo: null, deletedAt: null },
        data: { effectiveTo: removedAt, deletedAt: removedAt },
      }),
    ]);
  }

  // 6. Reporting lines
  const reportingEdges: Array<[string, string]> = [];

  const desiredReportingEdges = new Set(
    reportingEdges.map(([subordinateEmail, managerEmail]) => `${subordinateEmail}->${managerEmail}`),
  );
  const seedReportingLines = await prisma.reportingLine.findMany({
    where: {
      subordinateId: { in: retainedUserIds },
      deletedAt: null,
      validTo: null,
    },
    include: {
      subordinate: { select: { email: true } },
      manager: { select: { email: true } },
    },
  });
  for (const line of seedReportingLines) {
    const key = `${line.subordinate.email}->${line.manager.email}`;
    if (!desiredReportingEdges.has(key)) {
      await prisma.reportingLine.update({
        where: { id: line.id },
        data: { validTo: new Date() },
      });
    }
  }

  for (const [subEmail, mgrEmail] of reportingEdges) {
    const subordinateId = userMap.get(subEmail)!;
    const managerId = userMap.get(mgrEmail)!;
    const existing = await prisma.reportingLine.findFirst({
      where: { subordinateId, managerId, deletedAt: null, validTo: null },
    });
    if (!existing) {
      await prisma.reportingLine.create({
        data: {
          subordinateId,
          managerId,
          isPrimary: true,
          validFrom: new Date('2023-10-25T00:00:00.000Z'),
        },
      });
    }
  }

  // 7. Shifts & Real BeamOptics Production Lines (Bhosari, Pune)
  const shiftA = await prisma.shift.upsert({
    where: { code: 'SHIFT_A' },
    update: { deletedAt: null },
    create: { code: 'SHIFT_A', name: 'Bhosari Day Shift (A)', startTime: '08:00', endTime: '16:30' },
  });
  await prisma.shift.upsert({
    where: { code: 'SHIFT_B' },
    update: { deletedAt: null },
    create: { code: 'SHIFT_B', name: 'Bhosari Evening Shift (B)', startTime: '16:30', endTime: '01:00' },
  });

  const lineInChargeId = userMap.get('ritesh@beamoptics.in')!;
  const lineFtir = await prisma.productionLine.upsert({
    where: { code: 'LINE_FTIR' },
    update: { deletedAt: null },
    create: {
      code: 'LINE_FTIR',
      name: 'FTIR Milk & Liquid Analyzer Assembly Line',
      departmentId: prodDept.id,
      inChargeId: lineInChargeId,
      status: ProductionLineStatus.RUNNING,
    },
  });
  await prisma.productionLine.upsert({
    where: { code: 'LINE_REDCHECK' },
    update: { deletedAt: null },
    create: {
      code: 'LINE_REDCHECK',
      name: 'RedCheck Hb / HbA1c ISO 13485 Clean Line',
      departmentId: prodDept.id,
      inChargeId: lineInChargeId,
      status: ProductionLineStatus.RUNNING,
    },
  });

  // 8. Real BeamOptics R&D Projects, Sprints & Tasks
  const project = await prisma.project.upsert({
    where: { code: 'PRJ-FTIR-BMC' },
    update: { deletedAt: null },
    create: {
      code: 'PRJ-FTIR-BMC',
      name: 'Indigenous FTIR Milk Adulteration Platform (14+ Adulterants)',
      description:
        'Automated FTIR spectrometer calibration for urea, palm oil & microbial load screening at Bulk Milk Collection Centers.',
      departmentId: rndDept.id,
      status: 'ACTIVE',
      startDate: new Date('2026-10-01T00:00:00.000Z'),
    },
  });

  const sprint =
    (await prisma.sprint.findFirst({ where: { projectId: project.id, name: 'Sprint Q4-S3' } })) ??
    (await prisma.sprint.create({
      data: {
        projectId: project.id,
        name: 'Sprint Q4-S3',
        goal: 'RedCheck HbA1c optical cuvette stabilization & FSSAI spectral calibration',
        startDate: new Date('2026-11-15T00:00:00.000Z'),
        endDate: new Date('2026-12-20T00:00:00.000Z'),
        status: 'ACTIVE',
      },
    }));

  const engId = userMap.get('ashutosh@beamoptics.in')!;
  const leadId = userMap.get('ritesh@beamoptics.in')!;
  const ceoId = userMap.get('ritesh@beamoptics.in')!;
  const operatorId = userMap.get('ritesh@beamoptics.in')!;
  const qcId = userMap.get('ritesh@beamoptics.in')!;
  const accId = userMap.get('ritesh@beamoptics.in')!;

  const existingTaskCount = await prisma.task.count({ where: { projectId: project.id } });
  if (existingTaskCount === 0) {
    await prisma.task.create({
      data: {
        projectId: project.id,
        sprintId: sprint.id,
        title: 'Calibrate ZnSe Interferometer Baseline for Urea & Palm Oil Detection',
        description: 'Validate 14-adulterant FTIR spectral library against FSSAI reference samples.',
        assignerId: leadId,
        assigneeId: engId,
        priority: TaskPriority.HIGH,
        difficulty: 4,
        estimatedMinutes: 240,
        deadline: new Date('2026-12-12T18:00:00.000Z'),
        status: TaskStatus.IN_PROGRESS,
        createdBy: leadId,
      },
    });
  }

  // 9. Feature Flags (All modules unlocked)
  const defaultFlags = [
    { key: 'ai_assistant', enabled: true, description: 'Server-side AI gateway' },
    { key: 'production_module', enabled: true, description: 'Bhosari manufacturing & line board' },
    { key: 'hr_module', enabled: true, description: 'HR directory, attendance & leave' },
    { key: 'accounts_module', enabled: true, description: 'Accounts, invoices & payroll' },
    { key: 'quality_module', enabled: true, description: 'ISO 13485 QC inspections & defects' },
  ];
  for (const flag of defaultFlags) {
    await prisma.featureFlag.upsert({
      where: { key: flag.key },
      update: { enabled: flag.enabled, description: flag.description, deletedAt: null },
      create: flag,
    });
  }

  // 10. Production, ISO 13485 QC, Performance, Accounts & Operations Demo Records
  if ((await prisma.productionTarget.count({ where: { productionLineId: lineFtir.id } })) === 0) {
    await prisma.productionTarget.create({
      data: {
        productionLineId: lineFtir.id,
        shiftId: shiftA.id,
        targetDate: new Date(),
        targetUnits: 45,
        createdBy: lineInChargeId,
      },
    });
    await prisma.productionOutput.create({
      data: {
        productionLineId: lineFtir.id,
        shiftId: shiftA.id,
        operatorId,
        unitsProduced: 42,
        scrapUnits: 1,
        notes: 'FTIR Milk Analyzer optical benches aligned & burned in',
        createdBy: operatorId,
      },
    });
  }

  if ((await prisma.inspection.count({ where: { productionLineId: lineFtir.id } })) === 0) {
    await prisma.inspection.create({
      data: {
        productionLineId: lineFtir.id,
        inspectorId: qcId,
        batchCode: 'BO-FTIR-2612',
        sampleSize: 15,
        result: 'PASS',
        checklistJson: {
          iso13485Traceability: true,
          opticalAlignment: true,
          spectralDriftCheck: true,
          redCheckCuvetteTolerance: true,
        },
        notes: 'ISO 13485 lot release verified at Bhosari QC lab',
        createdBy: qcId,
      },
    });
  }

  const doneCount = await prisma.task.count({ where: { assigneeId: engId, status: TaskStatus.DONE } });
  if (doneCount < 5) {
    const now = new Date();
    for (let i = 1; i <= 5 - doneCount; i++) {
      await prisma.task.create({
        data: {
          projectId: project.id,
          sprintId: sprint.id,
          title: `RedCheck HbA1c Optical Calibration Run #${i}`,
          assignerId: leadId,
          assigneeId: engId,
          priority: TaskPriority.MEDIUM,
          difficulty: 3,
          estimatedMinutes: 120,
          deadline: new Date(now.getTime() + 86400_000),
          completedAt: now,
          status: TaskStatus.DONE,
          createdBy: leadId,
        },
      });
    }
    await prisma.employeeProfile.updateMany({
      where: { userId: engId },
      data: { optInLeaderboard: true },
    });
    const periodEnd = new Date();
    const periodStart = new Date(Date.UTC(periodEnd.getUTCFullYear(), periodEnd.getUTCMonth(), 1));
    await prisma.performanceSnapshot.upsert({
      where: { userId_periodStart_periodEnd: { userId: engId, periodStart, periodEnd } },
      update: {},
      create: {
        userId: engId,
        periodStart,
        periodEnd,
        completedTaskCount: 5,
        hasEnoughData: true,
        totalScore: 94.2,
        onTimeScore: 100,
        qualityScore: 100,
        efficiencyScore: 92,
        managerRatingScore: 82,
        weightsJson: { onTime: 0.35, quality: 0.25, efficiency: 0.25, managerRating: 0.15 },
        breakdownJson: { completedTaskCount: 5, onTimeTasks: 5, totalReworks: 0 },
        createdBy: ceoId,
      },
    });
  }

  if ((await prisma.invoice.count({ where: { invoiceNumber: 'BO-INV-2026-001' } })) === 0) {
    await prisma.invoice.create({
      data: {
        invoiceNumber: 'BO-INV-2026-001',
        customerName: 'QMS Medical Allied Services / Frontline Diagnostics',
        issueDate: new Date('2026-11-18T00:00:00Z'),
        dueDate: new Date('2026-12-18T00:00:00Z'),
        amount: 2450000,
        currency: 'INR',
        status: 'PAID',
        createdBy: accId,
      },
    });
    await prisma.expense.create({
      data: {
        submittedBy: accId,
        category: 'Optical Components & ISO 13485',
        description: 'ZnSe Coated Optical Windows & ISO 13485 Calibration Kits',
        amount: 240000,
        currency: 'INR',
        expenseDate: new Date('2026-11-24T00:00:00Z'),
        status: 'APPROVED',
        createdBy: accId,
      },
    });
    await prisma.payrollRun.create({
      data: {
        periodLabel: '2026-11-BO',
        periodStart: new Date('2026-11-01T00:00:00Z'),
        periodEnd: new Date('2026-11-30T23:59:59Z'),
        totalAmountEnc: encryptSensitiveField('1624000', ENCRYPTION_KEY),
        employeeCount: 2,
        status: 'PAID',
        processedAt: new Date('2026-11-30T12:00:00Z'),
        createdBy: accId,
      },
    });
  }

  if ((await prisma.vendor.count({ where: { code: 'BO-VND-OPT01' } })) === 0) {
    const vendor = await prisma.vendor.create({
      data: {
        code: 'BO-VND-OPT01',
        name: 'Pune Precision Photonics & Coatings',
        contactEmail: 'supply@precisionphotonics.example',
        rating: 4.8,
        createdBy: ceoId,
      },
    });
    await prisma.inventoryItem.upsert({
      where: { sku: 'IR-ZNSE-WIN01' },
      update: {},
      create: {
        sku: 'IR-ZNSE-WIN01',
        name: 'ZnSe ATR Crystal & Beamsplitter Assembly (FTIR)',
        category: 'Precision Optics',
        quantity: 120,
        reorderLevel: 30,
        unit: 'pcs',
        location: 'Bhosari Clean Store R1',
        createdBy: ceoId,
      },
    });
    await prisma.inventoryItem.upsert({
      where: { sku: 'RC-HBA1C-CUV' },
      update: {},
      create: {
        sku: 'RC-HBA1C-CUV',
        name: 'RedCheck Hb / HbA1c Optical Micro-Cuvette',
        category: 'Diagnostics Consumables',
        quantity: 1800,
        reorderLevel: 500,
        unit: 'pcs',
        location: 'Bhosari ISO-13485 Vault',
        createdBy: ceoId,
      },
    });
    await prisma.purchaseOrder.create({
      data: {
        poNumber: 'BO-PO-2026-089',
        vendorId: vendor.id,
        totalAmount: 580000,
        status: 'ORDERED',
        createdBy: ceoId,
      },
    });
  }

  console.log('BeamOptics Scientific Pvt. Ltd. seed completed.');
  console.log(`CEO Login: ritesh@beamoptics.in | CTO Login: ashutosh@beamoptics.in`);
  console.log('Seed complete.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
