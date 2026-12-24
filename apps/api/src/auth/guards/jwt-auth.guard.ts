import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { AuthActor } from '../../common/types/auth-context';
import { isLoopbackRequest } from '../../common/utils/is-loopback-request';
import { PrismaService } from '../../prisma/prisma.service';
import { AccessTokenPayload, AuthService } from '../auth.service';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthActor }>();

    if (
      this.configService.get<string>('NODE_ENV') === 'development' &&
      this.configService.get<boolean>('DEV_AUTH_BYPASS') === true &&
      isLoopbackRequest(request)
    ) {
      request.user = await this.authService.buildDevelopmentActor();
      return true;
    }

    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    const token = authHeader.slice(7).trim();
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    // Verify session is active and not revoked (instant revocation check)
    const session = await this.prisma.session.findFirst({
      where: {
        id: payload.sid,
        userId: payload.sub,
        deletedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });

    if (!session) {
      throw new UnauthorizedException('Session has been revoked');
    }

    const actor = await this.authService.buildAuthActor(payload.sub, payload.sid);
    if (!actor || actor.tokenVersion !== payload.tv) {
      throw new UnauthorizedException('Session invalidated or account deactivated');
    }

    request.user = actor;
    return true;
  }
}
