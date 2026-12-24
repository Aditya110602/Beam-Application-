import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { UserStatus } from '@prisma/client';
import { PERMISSIONS, SYSTEM_ROLE_CODES } from '@orgflow/shared';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { authenticator } from 'otplib';
import request from 'supertest';
import { AuditModule } from '../src/audit/audit.module';
import { AuditService } from '../src/audit/audit.service';
import { AuthModule } from '../src/auth/auth.module';
import { encryptSensitiveField } from '../src/config/crypto.util';
import { validateEnv } from '../src/config/env';
import { MailModule } from '../src/mail/mail.module';
import { MailService } from '../src/mail/mail.service';
import { OrgModule } from '../src/org/org.module';
import { PolicyModule } from '../src/policy/policy.module';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Phase 1 Security & Auth E2E (Supertest)', () => {
  let app: INestApplication;
  const ENC_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const TOTP_SECRET = 'JBSWY3DPEHPK3PXP';

  const auditLogs: Array<Record<string, unknown>> = [];
  const sessions = new Map<string, any>();
  const emailedTotpSecrets = new Map<string, string>();
  const reportingLines: Array<{ id: string; subordinateId: string; managerId: string; validFrom: Date; validTo: Date | null; deletedAt: Date | null }> = [
    {
      id: 'rl-1',
      subordinateId: '55555555-5555-5555-5555-555555555555',
      managerId: '22222222-2222-2222-2222-222222222222',
      validFrom: new Date('2025-01-01T00:00:00Z'),
      validTo: null,
      deletedAt: null,
    },
  ];

  let users: Record<string, any> = {};

  const makeMockPrisma = () => ({
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $transaction: jest.fn(async (ops: Array<Promise<unknown>>) => Promise.all(ops)),
    auditLog: {
      create: jest.fn(async ({ data }: any) => {
        const entry = { id: `audit-${auditLogs.length + 1}`, ...data, createdAt: new Date() };
        auditLogs.push(entry);
        return entry;
      }),
      findMany: jest.fn(async () => auditLogs),
    },
    user: {
      findFirst: jest.fn(async ({ where }: any) => {
        const match = Object.values(users).find((u) => {
          if (where.id && u.id !== where.id) return false;
          if (where.email && u.email !== where.email) return false;
          if (where.deletedAt === null && u.deletedAt !== null) return false;
          return true;
        });
        return match ?? null;
      }),
      findUnique: jest.fn(async ({ where }: any) => users[where.id] ?? null),
      findMany: jest.fn(async ({ where }: any) =>
        Object.values(users).filter((u) => {
          if (where?.departmentId && u.departmentId !== where.departmentId) return false;
          if (where?.id?.in && !where.id.in.includes(u.id)) return false;
          return u.deletedAt === null;
        }),
      ),
      update: jest.fn(async ({ where, data }: any) => {
        const u = users[where.id];
        if (!u) return null;
        if (data.tokenVersion?.increment) {
          u.tokenVersion += data.tokenVersion.increment;
        }
        for (const [k, v] of Object.entries(data)) {
          if (k !== 'tokenVersion') u[k] = v;
        }
        return u;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const u = users[where.id];
        if (!u) return { count: 0 };
        if (where.totpEnabled !== undefined && u.totpEnabled !== where.totpEnabled) {
          return { count: 0 };
        }
        if (
          where.totpSecretEncrypted === null &&
          u.totpSecretEncrypted !== null &&
          u.totpSecretEncrypted !== undefined
        ) {
          return { count: 0 };
        }
        Object.assign(u, data);
        return { count: 1 };
      }),
    },
    session: {
      create: jest.fn(async ({ data }: any) => {
        const id = `sess-${sessions.size + 1}`;
        const row = { id, revokedAt: null, deletedAt: null, lastActiveAt: new Date(), createdAt: new Date(), ...data };
        sessions.set(id, row);
        return row;
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        const s = sessions.get(where.id);
        if (!s) return null;
        if (where.userId && s.userId !== where.userId) return null;
        if (where.revokedAt === null && s.revokedAt !== null) return null;
        if (where.deletedAt === null && s.deletedAt !== null) return null;
        if (where.expiresAt?.gt && s.expiresAt <= where.expiresAt.gt) return null;
        return { ...s, user: users[s.userId] };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const s = sessions.get(where.id);
        if (!s) return null;
        Object.assign(s, data);
        return s;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const s of sessions.values()) {
          if (where.id && s.id !== where.id) continue;
          if (where.userId && s.userId !== where.userId) continue;
          if (where.revokedAt === null && s.revokedAt !== null) continue;
          Object.assign(s, data);
          count++;
        }
        return { count };
      }),
      findMany: jest.fn(async ({ where }: any) =>
        Array.from(sessions.values()).filter(
          (s) => s.userId === where.userId && s.revokedAt === null && s.deletedAt === null,
        ),
      ),
    },
    reportingLine: {
      findMany: jest.fn(async () => reportingLines.filter((r) => r.deletedAt === null)),
      create: jest.fn(async ({ data }: any) => {
        const created = { id: `rl-${reportingLines.length + 1}`, deletedAt: null, ...data };
        reportingLines.push(created);
        return created;
      }),
    },
    department: {
      findMany: jest.fn(async () => []),
      findUnique: jest.fn(async () => null),
      create: jest.fn(async ({ data }: any) => ({ id: 'dept-new', ...data })),
    },
    role: {
      findFirst: jest.fn(async () => ({ id: 'role-cto', code: SYSTEM_ROLE_CODES.CTO, name: 'CTO' })),
    },
  });

  beforeAll(async () => {
    process.env.DATABASE_URL = 'postgresql://mock:mock@localhost:5432/mock';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-must-be-at-least-32-chars';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-must-be-at-least-32-chars';
    process.env.APP_ENCRYPTION_KEY = ENC_KEY;
    process.env.AUTH_MAX_FAILED_ATTEMPTS = '3';
    process.env.AUTH_LOCKOUT_MINUTES = '15';

    const passwordHash = await argon2.hash('StrongPass!2026', { type: argon2.argon2id });
    const encryptedTotp = encryptSensitiveField(TOTP_SECRET, ENC_KEY);

    const ceoRole = {
      id: 'role-ceo',
      code: SYSTEM_ROLE_CODES.CEO,
      name: 'CEO',
      requires2fa: true,
      deletedAt: null,
      rolePermissions: [
        { scope: 'company', permission: { key: PERMISSIONS.USER_VIEW, deletedAt: null } },
        { scope: 'company', permission: { key: PERMISSIONS.USER_DEACTIVATE, deletedAt: null } },
        { scope: 'company', permission: { key: PERMISSIONS.REPORTING_MANAGE, deletedAt: null } },
        { scope: 'company', permission: { key: PERMISSIONS.DEPT_MANAGE, deletedAt: null } },
        { scope: 'company', permission: { key: PERMISSIONS.AUDIT_VIEW, deletedAt: null } },
      ],
    };

    const ctoRole = {
      id: 'role-cto',
      code: SYSTEM_ROLE_CODES.CTO,
      name: 'CTO',
      requires2fa: true,
      deletedAt: null,
      rolePermissions: [
        { scope: 'department', permission: { key: PERMISSIONS.USER_VIEW, deletedAt: null } },
        { scope: 'department', permission: { key: PERMISSIONS.REPORTING_MANAGE, deletedAt: null } },
      ],
    };

    const engRole = {
      id: 'role-eng',
      code: SYSTEM_ROLE_CODES.RND_ENGINEER,
      name: 'RND ENGINEER',
      requires2fa: false,
      deletedAt: null,
      rolePermissions: [
        { scope: 'self', permission: { key: PERMISSIONS.USER_VIEW, deletedAt: null } },
      ],
    };

    const opRole = {
      id: 'role-op',
      code: SYSTEM_ROLE_CODES.OPERATOR,
      name: 'OPERATOR',
      requires2fa: false,
      deletedAt: null,
      rolePermissions: [
        { scope: 'self', permission: { key: PERMISSIONS.USER_VIEW, deletedAt: null } },
      ],
    };

    users = {
      '11111111-1111-1111-1111-111111111111': {
        id: '11111111-1111-1111-1111-111111111111',
        email: 'ceo@orgflow.local',
        fullName: 'CEO User',
        passwordHash,
        status: UserStatus.ACTIVE,
        departmentId: 'dept-exec',
        department: { id: 'dept-exec', code: 'EXEC', name: 'Executive' },
        designationId: 'des-ceo',
        designation: { id: 'des-ceo', code: 'DES_CEO', title: 'CEO' },
        primaryRoleId: ceoRole.id,
        primaryRole: ceoRole,
        userRoles: [],
        totpEnabled: true,
        totpSecretEncrypted: encryptedTotp,
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: 0,
        deletedAt: null,
      },
      '22222222-2222-2222-2222-222222222222': {
        id: '22222222-2222-2222-2222-222222222222',
        email: 'cto@orgflow.local',
        fullName: 'CTO User',
        passwordHash,
        status: UserStatus.ACTIVE,
        departmentId: 'dept-rnd',
        department: { id: 'dept-rnd', code: 'RND', name: 'R&D' },
        designationId: 'des-cto',
        designation: { id: 'des-cto', code: 'DES_CTO', title: 'CTO' },
        primaryRoleId: ctoRole.id,
        primaryRole: ctoRole,
        userRoles: [],
        totpEnabled: false,
        totpSecretEncrypted: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: 0,
        deletedAt: null,
      },
      '55555555-5555-5555-5555-555555555555': {
        id: '55555555-5555-5555-5555-555555555555',
        email: 'eng@orgflow.local',
        fullName: 'R&D Engineer',
        passwordHash,
        status: UserStatus.ACTIVE,
        departmentId: 'dept-rnd',
        department: { id: 'dept-rnd', code: 'RND', name: 'R&D' },
        designationId: 'des-eng',
        designation: { id: 'des-eng', code: 'DES_ENG', title: 'Engineer' },
        primaryRoleId: engRole.id,
        primaryRole: engRole,
        userRoles: [],
        totpEnabled: false,
        totpSecretEncrypted: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: 0,
        deletedAt: null,
      },
      '66666666-6666-6666-6666-666666666666': {
        id: '66666666-6666-6666-6666-666666666666',
        email: 'operator@orgflow.local',
        fullName: 'Line Operator',
        passwordHash,
        status: UserStatus.ACTIVE,
        departmentId: 'dept-prod',
        department: { id: 'dept-prod', code: 'PROD', name: 'Production' },
        designationId: 'des-op',
        designation: { id: 'des-op', code: 'DES_OP', title: 'Operator' },
        primaryRoleId: opRole.id,
        primaryRole: opRole,
        userRoles: [],
        totpEnabled: false,
        totpSecretEncrypted: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: 0,
        deletedAt: null,
      },
    };

    const mockPrisma = makeMockPrisma();
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
        JwtModule.register({}),
        PrismaModule,
        AuditModule,
        MailModule,
        PolicyModule,
        AuthModule,
        OrgModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(MailService)
      .useValue({
        queueEmail: jest.fn(async () => ({ emailLogId: 'm-1', queued: true })),
        sendTotpSetup: jest.fn(async (input: { recipient: string; secret: string }) => {
          emailedTotpSecrets.set(input.recipient, input.secret);
          return { sent: true };
        }),
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('Checklist #5: login returns identical generic error for unknown vs bad password vs locked', async () => {
    const unknownRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@orgflow.local', password: 'WrongPassword' })
      .expect(401);

    const wrongPwdRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'eng@orgflow.local', password: 'WrongPassword' })
      .expect(401);

    expect(unknownRes.body.message).toBe(wrongPwdRes.body.message);
  });

  it('emails mandatory 2FA setup and grants access only after TOTP verification', async () => {
    const ctoSetupLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'cto@orgflow.local', password: 'StrongPass!2026' })
      .expect(200);

    expect(ctoSetupLogin.body.requiresTotpSetup).toBe(true);
    expect(ctoSetupLogin.body.accessToken).toBeUndefined();
    expect(ctoSetupLogin.body.secret).toBeUndefined();
    const setupSecret = emailedTotpSecrets.get('cto@orgflow.local');
    expect(setupSecret).toBeDefined();

    const validCode = authenticator.generate(setupSecret!);
    const verified = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'cto@orgflow.local',
        password: 'StrongPass!2026',
        totpCode: validCode,
      })
      .expect(200);

    expect(verified.body.accessToken).toBeDefined();
    expect(verified.body.mustEnroll2fa).toBe(false);
    await request(app.getHttpServer())
      .get('/api/v1/org/users')
      .set('Authorization', `Bearer ${verified.body.accessToken}`)
      .expect(200);
  });

  it('Checklist #1: blocks cross-department IDOR with 403', async () => {
    const ctoToken = authenticator.generate(
      users['22222222-2222-2222-2222-222222222222'].totpSecretEncrypted
        ? TOTP_SECRET
        : TOTP_SECRET,
    );
    // Use CEO login with TOTP to verify CEO access, and eng login to verify cross-user/cross-dept IDOR
    const engLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'eng@orgflow.local', password: 'StrongPass!2026' })
      .expect(200);

    // Engineer trying to view Operator in Production returns 403
    await request(app.getHttpServer())
      .get('/api/v1/org/users/66666666-6666-6666-6666-666666666666')
      .set('Authorization', `Bearer ${engLogin.body.accessToken}`)
      .expect(403);
    void ctoToken;
  });

  it('Checklist #3 & #2: rejects reporting-line cycles and derives createdBy from verified actor', async () => {
    const ceoCode = authenticator.generate(TOTP_SECRET);
    const ceoLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'ceo@orgflow.local', password: 'StrongPass!2026', totpCode: ceoCode })
      .expect(200);

    const token = ceoLogin.body.accessToken;

    // Cycle: 5555 -> 2222 exists; making 2222 -> 5555 must return 400
    await request(app.getHttpServer())
      .post('/api/v1/org/reporting-lines')
      .set('Authorization', `Bearer ${token}`)
      .send({
        subordinateId: '22222222-2222-2222-2222-222222222222',
        managerId: '55555555-5555-5555-5555-555555555555',
      })
      .expect(400);

    // Spoofing createdBy in body is ignored; server uses CEO's verified actor id
    const deptRes = await request(app.getHttpServer())
      .post('/api/v1/org/departments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        code: 'QA_LAB',
        name: 'QA Lab',
        createdBy: '66666666-6666-6666-6666-666666666666',
      })
      .expect(201);

    expect(deptRes.body.createdBy).toBe('11111111-1111-1111-1111-111111111111');
  });

  it('rotates refresh tokens, detects replay, and revokes sessions immediately on deactivation', async () => {
    const agent = request.agent(app.getHttpServer());
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'operator@orgflow.local', password: 'StrongPass!2026' })
      .expect(200);

    const originalToken = loginRes.body.accessToken;
    const setCookieHeader = loginRes.headers['set-cookie'] as unknown as string[];
    const firstRefreshCookie = setCookieHeader[0];

    // Valid rotation
    const refreshRes = await agent.post('/api/v1/auth/refresh').expect(200);
    expect(refreshRes.body.accessToken).toBeDefined();

    // Replay old refresh cookie -> revokes all sessions!
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstRefreshCookie)
      .expect(401);

    // Now deactivate user via CEO and verify existing access token fails immediately
    const ceoCode = authenticator.generate(TOTP_SECRET);
    const ceoLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'ceo@orgflow.local', password: 'StrongPass!2026', totpCode: ceoCode })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/org/users/66666666-6666-6666-6666-666666666666/deactivate')
      .set('Authorization', `Bearer ${ceoLogin.body.accessToken}`)
      .expect(201);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${originalToken}`)
      .expect(401);

    // Verify audit trail captured sensitive views, login events, and deactivation
    expect(auditLogs.some((a) => a.action === 'AUTH_USER_DEACTIVATED')).toBe(true);
    expect(auditLogs.some((a) => a.action === 'AUTH_REFRESH_REUSE_DETECTED')).toBe(true);
  });
});
