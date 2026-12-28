import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserStatus } from '@prisma/client';
import {
  ActivateAccountInput,
  AccessScope,
  ForgotPasswordInput,
  LoginInput,
  MANDATORY_2FA_ROLE_CODES,
  ResetPasswordInput,
  SYSTEM_ROLE_CODES,
} from '@orgflow/shared';
import * as argon2 from 'argon2';
import { authenticator } from 'otplib';
import { AuditService } from '../audit/audit.service';
import { AuthActor } from '../common/types/auth-context';
import {
  constantTimeEqual,
  decryptSensitiveField,
  encryptSensitiveField,
  generateOpaqueToken,
  hashOpaqueToken,
} from '../config/crypto.util';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  tv: number;
}

export interface AuthTokensResult {
  accessToken: string;
  refreshCookieValue: string;
  mustEnroll2fa: boolean;
  user: {
    id: string;
    email: string;
    fullName: string;
    departmentId: string;
    departmentCode: string;
    primaryRoleCode: string;
    totpEnabled: boolean;
    grants: Record<string, AccessScope>;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
    private readonly mailService: MailService,
  ) {}

  private get encryptionKey(): string {
    return this.configService.getOrThrow<string>('APP_ENCRYPTION_KEY');
  }

  private get accessSecret(): string {
    return this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
  }

  private get accessTtl(): number {
    return this.configService.get<number>('JWT_ACCESS_TTL_SECONDS') ?? 900;
  }

  private get refreshTtl(): number {
    return this.configService.get<number>('JWT_REFRESH_TTL_SECONDS') ?? 604800;
  }

  private get maxFailedAttempts(): number {
    return this.configService.get<number>('AUTH_MAX_FAILED_ATTEMPTS') ?? 5;
  }

  private get lockoutMinutes(): number {
    return this.configService.get<number>('AUTH_LOCKOUT_MINUTES') ?? 15;
  }

  private async generateUniqueTotpSecret(userId: string): Promise<string> {
    const otherUsers = await this.prisma.user.findMany({
      where: {
        id: { not: userId },
        deletedAt: null,
        status: UserStatus.ACTIVE,
        totpSecretEncrypted: { not: null },
      },
      select: { totpSecretEncrypted: true },
    });
    const existingSecrets = new Set(
      otherUsers.flatMap((row) =>
        row.totpSecretEncrypted
          ? [decryptSensitiveField(row.totpSecretEncrypted, this.encryptionKey)]
          : [],
      ),
    );

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const secret = authenticator.generateSecret();
      if (!existingSecrets.has(secret)) return secret;
    }

    throw new ServiceUnavailableException('Unable to create a unique authenticator key.');
  }

  async buildDevelopmentActor(): Promise<AuthActor> {
    const developer = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        status: UserStatus.ACTIVE,
        primaryRole: { is: { code: SYSTEM_ROLE_CODES.DEVELOPER } },
      },
      select: { id: true },
    });
    const user =
      developer ??
      (await this.prisma.user.findFirst({
        where: {
          deletedAt: null,
          status: UserStatus.ACTIVE,
          primaryRole: { is: { code: SYSTEM_ROLE_CODES.CEO } },
        },
        select: { id: true },
      }));

    if (!user) {
      throw new ServiceUnavailableException(
        'Local auth bypass needs an active developer or CEO account.',
      );
    }

    const actor = await this.buildAuthActor(user.id, 'local-development-bypass');
    if (!actor) {
      throw new ServiceUnavailableException('Unable to load the local bypass account.');
    }
    return actor;
  }

  /**
   * Builds the full AuthActor context from DB (never from client claims).
   */
  async buildAuthActor(userId: string, sessionId: string): Promise<AuthActor | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: {
        department: true,
        primaryRole: {
          include: {
            rolePermissions: {
              where: { deletedAt: null },
              include: { permission: true },
            },
          },
        },
        userRoles: {
          where: { deletedAt: null },
          include: {
            role: {
              include: {
                rolePermissions: {
                  where: { deletedAt: null },
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      return null;
    }

    const grants: Record<string, AccessScope> = {};
    const scopeRank: Record<AccessScope, number> = {
      self: 1,
      direct_reports: 2,
      subtree: 3,
      department: 4,
      company: 5,
    };

    const mergeGrants = (
      rps: Array<{ scope: AccessScope; permission: { key: string; deletedAt: Date | null } }>,
    ) => {
      for (const rp of rps) {
        if (rp.permission.deletedAt) continue;
        const existing = grants[rp.permission.key];
        if (!existing || scopeRank[rp.scope] > scopeRank[existing]) {
          grants[rp.permission.key] = rp.scope;
        }
      }
    };

    mergeGrants(user.primaryRole.rolePermissions);
    const roleCodes = new Set<string>([user.primaryRole.code]);
    for (const ur of user.userRoles) {
      if (ur.role.deletedAt) continue;
      roleCodes.add(ur.role.code);
      mergeGrants(ur.role.rolePermissions);
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      departmentId: user.departmentId,
      departmentCode: user.department.code,
      designationId: user.designationId,
      primaryRoleId: user.primaryRoleId,
      primaryRoleCode: user.primaryRole.code,
      roleCodes: Array.from(roleCodes),
      grants,
      sessionId,
      tokenVersion: user.tokenVersion,
      totpEnabled: user.totpEnabled,
    };
  }

  async login(
    input: LoginInput,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<
    AuthTokensResult | { requiresTotp: true } | { requiresTotpSetup: true }
  > {
    const email = input.email.toLowerCase();
    const genericFailureMessage = 'Invalid credentials or account unavailable';

    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
      include: {
        department: true,
        primaryRole: true,
      },
    });

    if (!user || !user.passwordHash) {
      await this.auditService.log({
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'auth',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'unknown_or_unactivated' },
      });
      throw new UnauthorizedException(genericFailureMessage);
    }

    if (user.status === UserStatus.DEACTIVATED || user.status === UserStatus.PENDING_ACTIVATION) {
      await this.auditService.log({
        actorId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'auth',
        departmentId: user.departmentId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: `status_${user.status}` },
      });
      throw new UnauthorizedException(genericFailureMessage);
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      await this.auditService.log({
        actorId: user.id,
        action: 'AUTH_LOGIN_LOCKED_ATTEMPT',
        resourceType: 'auth',
        departmentId: user.departmentId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException(genericFailureMessage);
    }

    const passwordValid = await argon2.verify(user.passwordHash, input.password);
    if (!passwordValid) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= this.maxFailedAttempts;
      const lockedUntil = shouldLock
        ? new Date(now.getTime() + this.lockoutMinutes * 60 * 1000)
        : null;

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: nextAttempts,
          lockedUntil,
          status: shouldLock ? UserStatus.LOCKED : user.status,
        },
      });

      await this.auditService.log({
        actorId: user.id,
        action: shouldLock ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED',
        resourceType: 'auth',
        departmentId: user.departmentId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { failedAttempts: nextAttempts },
      });

      throw new UnauthorizedException(genericFailureMessage);
    }

    // Unlock if cooldown elapsed
    if (user.status === UserStatus.LOCKED || user.failedLoginAttempts > 0) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          status: UserStatus.ACTIVE,
        },
      });
    }

    const devTotpBypass =
      this.configService.get<string>('NODE_ENV') === 'development' &&
      this.configService.get<boolean>('DEV_TOTP_BYPASS') === true;
    const requiresTotp =
      !devTotpBypass &&
      (user.totpEnabled ||
        user.primaryRole.requires2fa ||
        MANDATORY_2FA_ROLE_CODES.has(user.primaryRole.code));
    if (requiresTotp) {
      let encryptedSecret = user.totpSecretEncrypted;
      if (!encryptedSecret) {
        const generatedSecret = await this.generateUniqueTotpSecret(user.id);
        const generatedSecretEncrypted = encryptSensitiveField(
          generatedSecret,
          this.encryptionKey,
        );
        const savedSecret = await this.prisma.user.updateMany({
          where: {
            id: user.id,
            totpEnabled: false,
            totpSecretEncrypted: null,
          },
          data: { totpSecretEncrypted: generatedSecretEncrypted },
        });
        if (savedSecret.count === 1) {
          encryptedSecret = generatedSecretEncrypted;
        } else {
          const currentUser = await this.prisma.user.findUnique({
            where: { id: user.id },
            select: { totpSecretEncrypted: true },
          });
          encryptedSecret = currentUser?.totpSecretEncrypted ?? null;
        }
      }

      if (!encryptedSecret) {
        throw new UnauthorizedException(genericFailureMessage);
      }

      const secret = decryptSensitiveField(encryptedSecret, this.encryptionKey);
      if (!input.totpCode) {
        if (user.totpEnabled) {
          return { requiresTotp: true };
        }

        const otpauthUrl = authenticator.keyuri(user.email, 'BeamOptics', secret);
        const delivery = await this.mailService.sendTotpSetup({
          recipient: user.email,
          fullName: user.fullName,
          secret,
          otpauthUrl,
          createdBy: user.id,
        });
        if (!delivery.sent) {
          await this.auditService.log({
            actorId: user.id,
            action: 'AUTH_TOTP_SETUP_DELIVERY_FAILED',
            resourceType: 'auth',
            departmentId: user.departmentId,
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          });
          throw new ServiceUnavailableException(
            'Unable to send your Authenticator setup email. Please contact the administrator.',
          );
        }

        await this.auditService.log({
          actorId: user.id,
          action: 'AUTH_TOTP_SETUP_SENT',
          resourceType: 'auth',
          departmentId: user.departmentId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
        return { requiresTotpSetup: true };
      }

      const validTotp = authenticator.verify({ token: input.totpCode, secret });
      if (!validTotp) {
        await this.auditService.log({
          actorId: user.id,
          action: 'AUTH_TOTP_FAILED',
          resourceType: 'auth',
          departmentId: user.departmentId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
        throw new UnauthorizedException(genericFailureMessage);
      }

      if (!user.totpEnabled) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { totpEnabled: true },
        });
        await this.auditService.log({
          actorId: user.id,
          action: 'AUTH_TOTP_ENABLED',
          resourceType: 'user',
          resourceId: user.id,
          departmentId: user.departmentId,
        });
      }
    }

    const mustEnroll2fa = false;

    const rawRefreshSecret = generateOpaqueToken(48);
    const refreshExpiresAt = new Date(now.getTime() + this.refreshTtl * 1000);
    const deviceInfo = meta.userAgent?.slice(0, 255) ?? 'Unknown Device';

    const knownDevice = user.lastLoginAt
      ? await this.prisma.session.findFirst({
          where: {
            userId: user.id,
            deviceInfo,
            ipAddress: meta.ipAddress ?? null,
            deletedAt: null,
          },
          select: { id: true },
        })
      : { id: 'first-login' };

    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: hashOpaqueToken(rawRefreshSecret),
        deviceInfo,
        ipAddress: meta.ipAddress ?? null,
        expiresAt: refreshExpiresAt,
        createdBy: user.id,
      },
    });

    if (!knownDevice) {
      await this.mailService.queueEmail({
        recipient: user.email,
        template: 'new_device_security_alert',
        createdBy: user.id,
        variables: {
          fullName: user.fullName,
          ipAddress: meta.ipAddress ?? 'Unknown',
          deviceInfo,
          timestampUtc: now.toISOString(),
        },
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: now },
    });

    const actor = await this.buildAuthActor(user.id, session.id);
    if (!actor) {
      throw new UnauthorizedException(genericFailureMessage);
    }

    const accessToken = await this.signAccessToken({
      sub: user.id,
      sid: session.id,
      tv: actor.tokenVersion,
    });

    await this.auditService.log({
      actorId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      resourceType: 'session',
      resourceId: session.id,
      departmentId: user.departmentId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { mustEnroll2fa },
    });

    return {
      accessToken,
      refreshCookieValue: `${session.id}.${rawRefreshSecret}`,
      mustEnroll2fa,
      user: {
        id: actor.id,
        email: actor.email,
        fullName: actor.fullName,
        departmentId: actor.departmentId,
        departmentCode: actor.departmentCode,
        primaryRoleCode: actor.primaryRoleCode,
        totpEnabled: actor.totpEnabled,
        grants: actor.grants,
      },
    };
  }

  async refresh(
    cookieValue: string | undefined,
    meta: { ipAddress?: string; userAgent?: string },
  ): Promise<AuthTokensResult> {
    if (!cookieValue || !cookieValue.includes('.')) {
      throw new UnauthorizedException('Invalid refresh session');
    }

    const [sessionId, rawSecret] = cookieValue.split('.', 2);
    if (!sessionId || !rawSecret) {
      throw new UnauthorizedException('Invalid refresh session');
    }

    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, deletedAt: null },
      include: { user: { include: { primaryRole: true } } },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Session expired or revoked');
    }

    if (session.user.deletedAt || session.user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Account is inactive');
    }

    const presentedHash = hashOpaqueToken(rawSecret);
    if (!constantTimeEqual(presentedHash, session.refreshTokenHash)) {
      // Refresh token replay detected: revoke all sessions immediately
      await this.revokeAllUserSessions(session.userId, session.userId, 'REFRESH_REUSE_DETECTED');
      throw new UnauthorizedException('Refresh token reuse detected; all sessions revoked');
    }

    const newRawSecret = generateOpaqueToken(48);
    const now = new Date();
    const nextExpiresAt = new Date(now.getTime() + this.refreshTtl * 1000);

    await this.prisma.session.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: hashOpaqueToken(newRawSecret),
        lastActiveAt: now,
        expiresAt: nextExpiresAt,
      },
    });

    const actor = await this.buildAuthActor(session.userId, session.id);
    if (!actor) {
      throw new UnauthorizedException('Account is inactive');
    }

    const mustEnroll2fa = false;

    const accessToken = await this.signAccessToken({
      sub: actor.id,
      sid: session.id,
      tv: actor.tokenVersion,
    });

    await this.auditService.log({
      actorId: actor.id,
      action: 'AUTH_REFRESH',
      resourceType: 'session',
      resourceId: session.id,
      departmentId: actor.departmentId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      accessToken,
      refreshCookieValue: `${session.id}.${newRawSecret}`,
      mustEnroll2fa,
      user: {
        id: actor.id,
        email: actor.email,
        fullName: actor.fullName,
        departmentId: actor.departmentId,
        departmentCode: actor.departmentCode,
        primaryRoleCode: actor.primaryRoleCode,
        totpEnabled: actor.totpEnabled,
        grants: actor.grants,
      },
    };
  }

  async logout(sessionId: string, actorId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, userId: actorId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.auditService.log({
      actorId,
      action: 'AUTH_LOGOUT',
      resourceType: 'session',
      resourceId: sessionId,
    });
  }

  async revokeAllUserSessions(
    userId: string,
    actorId: string,
    reason = 'LOGOUT_EVERYWHERE',
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      }),
      this.prisma.user.update({
        where: { id: userId },
        data: { tokenVersion: { increment: 1 } },
      }),
    ]);

    await this.auditService.log({
      actorId,
      action: `AUTH_${reason}`,
      resourceType: 'user',
      resourceId: userId,
    });
  }

  async listSessions(userId: string) {
    return this.prisma.session.findMany({
      where: {
        userId,
        deletedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastActiveAt: 'desc' },
      select: {
        id: true,
        deviceInfo: true,
        ipAddress: true,
        lastActiveAt: true,
        createdAt: true,
        expiresAt: true,
      },
    });
  }

  async revokeSession(actorId: string, sessionId: string) {
    await this.prisma.session.updateMany({
      where: { id: sessionId, userId: actorId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.auditService.log({
      actorId,
      action: 'AUTH_SESSION_REVOKED',
      resourceType: 'session',
      resourceId: sessionId,
    });
    return { success: true };
  }

  async activateAccount(input: ActivateAccountInput, meta: { ipAddress?: string }) {
    const tokenHash = hashOpaqueToken(input.token);
    const now = new Date();

    const tokenRecord = await this.prisma.activationToken.findFirst({
      where: {
        tokenHash,
        purpose: 'ACTIVATION',
        deletedAt: null,
      },
      include: { user: true },
    });

    if (
      !tokenRecord ||
      tokenRecord.usedAt ||
      tokenRecord.revokedAt ||
      tokenRecord.expiresAt <= now ||
      tokenRecord.user.deletedAt ||
      tokenRecord.user.status === UserStatus.DEACTIVATED
    ) {
      throw new BadRequestException('Invalid, used, or expired activation link');
    }

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });

    await this.prisma.$transaction([
      this.prisma.activationToken.update({
        where: { id: tokenRecord.id },
        data: { usedAt: now },
      }),
      this.prisma.user.update({
        where: { id: tokenRecord.userId },
        data: {
          passwordHash,
          status: UserStatus.ACTIVE,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),
    ]);

    await this.auditService.log({
      actorId: tokenRecord.userId,
      action: 'AUTH_ACCOUNT_ACTIVATED',
      resourceType: 'user',
      resourceId: tokenRecord.userId,
      departmentId: tokenRecord.user.departmentId,
      ipAddress: meta.ipAddress,
    });

    return { activated: true, email: tokenRecord.user.email };
  }

  async forgotPassword(input: ForgotPasswordInput, meta: { ipAddress?: string }) {
    const email = input.email.toLowerCase();
    const genericResponse = {
      message: 'If an eligible account exists, a password reset email has been queued.',
    };

    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      await this.auditService.log({
        action: 'AUTH_PASSWORD_RESET_REQUESTED',
        resourceType: 'auth',
        ipAddress: meta.ipAddress,
        metadata: { eligible: false },
      });
      return genericResponse;
    }

    const now = new Date();
    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000);
    const webUrl = this.configService.get<string>('WEB_URL') ?? 'http://localhost:3000';

    await this.prisma.$transaction([
      this.prisma.activationToken.updateMany({
        where: {
          userId: user.id,
          purpose: 'PASSWORD_RESET',
          usedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: now },
      }),
      this.prisma.activationToken.create({
        data: {
          userId: user.id,
          tokenHash: hashOpaqueToken(rawToken),
          purpose: 'PASSWORD_RESET',
          expiresAt,
          createdBy: user.id,
        },
      }),
    ]);

    await this.mailService.queueEmail({
      recipient: user.email,
      template: 'password_reset',
      createdBy: user.id,
      variables: {
        fullName: user.fullName,
        resetUrl: `${webUrl}/reset-password?token=${encodeURIComponent(rawToken)}`,
      },
    });

    await this.auditService.log({
      actorId: user.id,
      action: 'AUTH_PASSWORD_RESET_REQUESTED',
      resourceType: 'user',
      resourceId: user.id,
      departmentId: user.departmentId,
      ipAddress: meta.ipAddress,
      metadata: { eligible: true },
    });

    return genericResponse;
  }

  async resetPassword(input: ResetPasswordInput, meta: { ipAddress?: string }) {
    const tokenHash = hashOpaqueToken(input.token);
    const now = new Date();

    const tokenRecord = await this.prisma.activationToken.findFirst({
      where: {
        tokenHash,
        purpose: 'PASSWORD_RESET',
        deletedAt: null,
      },
      include: { user: true },
    });

    if (
      !tokenRecord ||
      tokenRecord.usedAt ||
      tokenRecord.revokedAt ||
      tokenRecord.expiresAt <= now ||
      tokenRecord.user.deletedAt ||
      tokenRecord.user.status === UserStatus.DEACTIVATED
    ) {
      throw new BadRequestException('Invalid, used, or expired reset token');
    }

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });

    await this.prisma.$transaction([
      this.prisma.activationToken.update({
        where: { id: tokenRecord.id },
        data: { usedAt: now },
      }),
      this.prisma.user.update({
        where: { id: tokenRecord.userId },
        data: {
          passwordHash,
          failedLoginAttempts: 0,
          lockedUntil: null,
          status: UserStatus.ACTIVE,
          tokenVersion: { increment: 1 },
        },
      }),
      this.prisma.session.updateMany({
        where: { userId: tokenRecord.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);

    await this.auditService.log({
      actorId: tokenRecord.userId,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      resourceType: 'user',
      resourceId: tokenRecord.userId,
      departmentId: tokenRecord.user.departmentId,
      ipAddress: meta.ipAddress,
    });

    return { reset: true };
  }

  private async signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      secret: this.accessSecret,
      expiresIn: this.accessTtl,
    });
  }
}
