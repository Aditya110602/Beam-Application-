import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserStatus } from '@prisma/client';
import { PERMISSIONS, SYSTEM_ROLE_CODES } from '@orgflow/shared';
import { AuditService } from '../src/audit/audit.service';
import { AuthService } from '../src/auth/auth.service';
import { AuthActor } from '../src/common/types/auth-context';
import { hashOpaqueToken } from '../src/config/crypto.util';
import { MailService } from '../src/mail/mail.service';
import { PolicyService } from '../src/policy/policy.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { UsersService } from '../src/users/users.service';

describe('Phase 2: Activation Tokens, Password Reset, Transfers & Resilient Email Queue', () => {
  const tokenStore = new Map<string, any>();
  const userStore = new Map<string, any>();
  const historyStore: any[] = [];
  const emailLogStore: any[] = [];
  const auditStore: any[] = [];

  const mockConfig = {
    get: jest.fn((k: string) => {
      if (k === 'WEB_URL') return 'http://localhost:3000';
      if (k === 'REDIS_URL') return 'redis://localhost:6379';
      return undefined;
    }),
    getOrThrow: jest.fn((k: string) => {
      if (k === 'APP_ENCRYPTION_KEY') {
        return '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      }
      if (k === 'JWT_ACCESS_SECRET') return 'test-access-secret-minimum-32-characters-long';
      return 'secret';
    }),
  } as unknown as ConfigService;

  const mockPrisma = {
    $transaction: jest.fn(async (arg: any) => {
      if (typeof arg === 'function') return arg(mockPrisma);
      return Promise.all(arg);
    }),
    department: {
      findFirst: jest.fn(async ({ where }: any) => ({ id: where.id, code: 'PROD', name: 'Production' })),
    },
    designation: {
      findFirst: jest.fn(async ({ where }: any) => ({ id: where.id, code: 'DES_OP', title: 'Operator' })),
    },
    role: {
      findFirst: jest.fn(async ({ where }: any) => ({ id: where.id, code: SYSTEM_ROLE_CODES.OPERATOR, name: 'Operator' })),
    },
    user: {
      findUnique: jest.fn(async ({ where }: any) => {
        for (const u of userStore.values()) {
          if (where.email && u.email === where.email) return u;
          if (where.id && u.id === where.id) return u;
        }
        return null;
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        for (const u of userStore.values()) {
          if (where.id && u.id !== where.id) continue;
          if (where.email && u.email !== where.email) continue;
          return u;
        }
        return null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const u = {
          id: `user-${userStore.size + 1}`,
          ...data,
          deletedAt: null,
          department: { id: data.departmentId, code: 'PROD', name: 'Production' },
          designation: { id: data.designationId, code: 'DES_OP', title: 'Operator' },
          primaryRole: { id: data.primaryRoleId, code: SYSTEM_ROLE_CODES.OPERATOR, name: 'Operator' },
        };
        userStore.set(u.id, u);
        return u;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const u = userStore.get(where.id);
        Object.assign(u, data);
        return u;
      }),
    },
    userRole: { create: jest.fn(async () => ({})) },
    employeeProfile: { create: jest.fn(async () => ({})), updateMany: jest.fn(async () => ({})) },
    assignmentHistory: {
      create: jest.fn(async ({ data }: any) => {
        const h = { id: `hist-${historyStore.length + 1}`, effectiveTo: null, deletedAt: null, ...data };
        historyStore.push(h);
        return h;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        for (const h of historyStore) {
          if (h.userId === where.userId && h.effectiveTo === null) {
            Object.assign(h, data);
          }
        }
        return { count: 1 };
      }),
      findMany: jest.fn(async ({ where }: any) => historyStore.filter((h) => h.userId === where.userId)),
    },
    activationToken: {
      create: jest.fn(async ({ data }: any) => {
        const t = { id: `tok-${tokenStore.size + 1}`, usedAt: null, revokedAt: null, deletedAt: null, ...data };
        tokenStore.set(t.tokenHash, t);
        return t;
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        const t = tokenStore.get(where.tokenHash);
        if (!t || t.purpose !== where.purpose) return null;
        return { ...t, user: userStore.get(t.userId) };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        for (const t of tokenStore.values()) {
          if (t.id === where.id) Object.assign(t, data);
        }
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        for (const t of tokenStore.values()) {
          if (t.userId === where.userId && t.purpose === where.purpose && t.usedAt === null) {
            Object.assign(t, data);
          }
        }
      }),
    },
    emailLog: {
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `mail-${emailLogStore.length + 1}`, ...data };
        emailLogStore.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = emailLogStore.find((e) => e.id === where.id);
        if (row) Object.assign(row, data);
        return row;
      }),
    },
    session: {
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
    auditLog: {
      create: jest.fn(async ({ data }: any) => {
        auditStore.push(data);
        return data;
      }),
    },
  } as unknown as PrismaService;

  const auditService = new AuditService(mockPrisma);
  const mailService = new MailService(mockPrisma, mockConfig, auditService);
  const policyService = new PolicyService(mockPrisma);
  const authService = new AuthService(mockPrisma, new JwtService({}), mockConfig, auditService, mailService);
  const usersService = new UsersService(mockPrisma, policyService, auditService, mailService, mockConfig);

  const hrActor: AuthActor = {
    id: 'hr-1',
    email: 'hr@orgflow.local',
    fullName: 'HR Manager',
    departmentId: 'dept-hr',
    departmentCode: 'HR',
    designationId: 'des-hr',
    primaryRoleId: 'role-hr',
    primaryRoleCode: SYSTEM_ROLE_CODES.HR_MANAGER,
    roleCodes: [SYSTEM_ROLE_CODES.HR_MANAGER],
    grants: {
      [PERMISSIONS.USER_CREATE]: 'company',
      [PERMISSIONS.USER_UPDATE]: 'company',
      [PERMISSIONS.USER_VIEW]: 'company',
    },
    sessionId: 'sess-hr',
    tokenVersion: 0,
    totpEnabled: true,
  };

  it('Checklist #12 & #4: SMTP/queue failure never blocks user creation; activation tokens are hashed and single-use', async () => {
    // Force BullMQ queue failure
    jest.spyOn(mailService as any, 'getQueue').mockReturnValue({
      add: jest.fn().mockRejectedValue(new Error('Redis connection refused')),
    });

    let capturedActivationUrl = '';
    const origQueueEmail = mailService.queueEmail.bind(mailService);
    jest.spyOn(mailService, 'queueEmail').mockImplementation(async (input) => {
      if (input.variables.activationUrl) {
        capturedActivationUrl = String(input.variables.activationUrl);
      }
      return origQueueEmail(input);
    });

    const created = await usersService.createUser(hrActor, {
      email: 'new.operator@orgflow.local',
      fullName: 'New Operator',
      departmentId: 'dept-prod',
      designationId: 'des-op',
      primaryRoleId: 'role-op',
      preferredLanguage: 'en',
    });

    expect(created.user.status).toBe(UserStatus.PENDING_ACTIVATION);
    expect(created.emailQueued).toBe(false);
    expect(emailLogStore[0].status).toBe('FAILED');

    const rawToken = decodeURIComponent(capturedActivationUrl.split('token=')[1]);
    const tokenHash = hashOpaqueToken(rawToken);
    expect(tokenStore.has(rawToken)).toBe(false);
    expect(tokenStore.has(tokenHash)).toBe(true);

    // Single-use activation succeeds once, then rejects replay
    const activated = await authService.activateAccount(
      { token: rawToken, password: 'Valid!Password2026' },
      { ipAddress: '127.0.0.1' },
    );
    expect(activated.activated).toBe(true);

    await expect(
      authService.activateAccount(
        { token: rawToken, password: 'Valid!Password2026' },
        { ipAddress: '127.0.0.1' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('Checklist #5: forgot-password returns identical generic response whether email exists or not', async () => {
    const r1 = await authService.forgotPassword(
      { email: 'missing.user@orgflow.local' },
      { ipAddress: '127.0.0.1' },
    );
    const r2 = await authService.forgotPassword(
      { email: 'new.operator@orgflow.local' },
      { ipAddress: '127.0.0.1' },
    );
    expect(r1.message).toBe(r2.message);
  });

  it('Checklist #10: department transfer preserves assignment_history', async () => {
    const targetUser = Array.from(userStore.values())[0];
    await usersService.updateUser(hrActor, targetUser.id, {
      departmentId: 'dept-ops',
      designationId: 'des-ops',
      transferReason: 'Cross-training rotation',
    });

    const hist = await usersService.getAssignmentHistory(hrActor, targetUser.id);
    expect(hist).toHaveLength(2);
    const closed = hist.find((h) => h.departmentId === 'dept-prod');
    const active = hist.find((h) => h.departmentId === 'dept-ops');
    expect(closed?.effectiveTo).not.toBeNull();
    expect(active?.effectiveTo).toBeNull();
  });
});
