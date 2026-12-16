import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PERMISSIONS, SYSTEM_ROLE_CODES } from '@orgflow/shared';
import { AuthActor } from '../src/common/types/auth-context';
import { PolicyService } from '../src/policy/policy.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('PolicyService (RBAC + Scope + Department + Cycle Engine)', () => {
  const reportingLines = [
    { subordinateId: 'cto', managerId: 'ceo' },
    { subordinateId: 'rnd-lead', managerId: 'cto' },
    { subordinateId: 'rnd-eng', managerId: 'rnd-lead' },
    { subordinateId: 'line-ic', managerId: 'prod-mgr' },
    { subordinateId: 'operator-1', managerId: 'line-ic' },
  ];

  const mockPrisma = {
    reportingLine: {
      findMany: jest.fn(async () => reportingLines),
    },
  } as unknown as PrismaService;

  const policy = new PolicyService(mockPrisma);

  const makeActor = (overrides: Partial<AuthActor>): AuthActor => ({
    id: 'user-1',
    email: 'user@orgflow.local',
    fullName: 'User',
    departmentId: 'dept-rnd',
    departmentCode: 'RND',
    designationId: 'des-1',
    primaryRoleId: 'role-1',
    primaryRoleCode: SYSTEM_ROLE_CODES.RND_ENGINEER,
    roleCodes: [SYSTEM_ROLE_CODES.RND_ENGINEER],
    grants: {},
    sessionId: 'sess-1',
    tokenVersion: 0,
    totpEnabled: false,
    ...overrides,
  });

  it('enforces cross-department boundary for non-CEO roles (IDOR prevention)', async () => {
    const cto = makeActor({
      id: 'cto',
      departmentId: 'dept-rnd',
      primaryRoleCode: SYSTEM_ROLE_CODES.CTO,
      grants: { [PERMISSIONS.USER_VIEW]: 'department' },
    });

    await expect(
      policy.assertCanAccessUser(cto, PERMISSIONS.USER_VIEW, {
        id: 'operator-1',
        departmentId: 'dept-prod',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows CEO company scope across departments', async () => {
    const ceo = makeActor({
      id: 'ceo',
      departmentId: 'dept-exec',
      primaryRoleCode: SYSTEM_ROLE_CODES.CEO,
      roleCodes: [SYSTEM_ROLE_CODES.CEO],
      grants: { [PERMISSIONS.USER_VIEW]: 'company' },
    });

    await expect(
      policy.assertCanAccessUser(ceo, PERMISSIONS.USER_VIEW, {
        id: 'operator-1',
        departmentId: 'dept-prod',
      }),
    ).resolves.toBeUndefined();
  });

  it('builds scoped Prisma where clauses for subtree vs self', async () => {
    const lineIc = makeActor({
      id: 'line-ic',
      departmentId: 'dept-prod',
      primaryRoleCode: SYSTEM_ROLE_CODES.LINE_IN_CHARGE,
      grants: { [PERMISSIONS.USER_VIEW]: 'subtree' },
    });

    const where = await policy.buildUserScopeWhere(lineIc, PERMISSIONS.USER_VIEW);
    expect(where).toEqual({
      deletedAt: null,
      departmentId: 'dept-prod',
      id: { in: ['line-ic', 'operator-1'] },
    });

    const operator = makeActor({
      id: 'operator-1',
      departmentId: 'dept-prod',
      grants: { [PERMISSIONS.USER_VIEW]: 'self' },
    });
    const selfWhere = await policy.buildUserScopeWhere(operator, PERMISSIONS.USER_VIEW);
    expect(selfWhere).toEqual({ deletedAt: null, id: 'operator-1' });
  });

  it('rejects direct and transitive reporting-line cycles', async () => {
    await expect(policy.assertNoReportingCycle('cto', 'cto')).rejects.toThrow(BadRequestException);

    // Existing chain: rnd-eng -> rnd-lead -> cto -> ceo
    // Making ceo report to rnd-eng creates a cycle: ceo -> rnd-eng -> rnd-lead -> cto -> ceo
    await expect(policy.assertNoReportingCycle('ceo', 'rnd-eng')).rejects.toThrow(
      BadRequestException,
    );

    // Valid acyclic edge: new-eng -> rnd-lead
    await expect(policy.assertNoReportingCycle('new-eng', 'rnd-lead')).resolves.toBeUndefined();
  });

  it('prevents self-promotion and restricts CEO/CTO role modification to CEO only', () => {
    const hrManager = makeActor({
      id: 'hr-1',
      primaryRoleCode: SYSTEM_ROLE_CODES.HR_MANAGER,
      roleCodes: [SYSTEM_ROLE_CODES.HR_MANAGER],
    });

    expect(() =>
      policy.assertCanManageRole(hrManager, SYSTEM_ROLE_CODES.HR_MANAGER, 'hr-1'),
    ).toThrow(ForbiddenException);

    expect(() =>
      policy.assertCanManageRole(hrManager, SYSTEM_ROLE_CODES.CTO, 'cto'),
    ).toThrow(ForbiddenException);

    const ceo = makeActor({
      id: 'ceo',
      primaryRoleCode: SYSTEM_ROLE_CODES.CEO,
      roleCodes: [SYSTEM_ROLE_CODES.CEO],
    });
    expect(() => policy.assertCanManageRole(ceo, SYSTEM_ROLE_CODES.CTO, 'cto')).not.toThrow();
  });
});
