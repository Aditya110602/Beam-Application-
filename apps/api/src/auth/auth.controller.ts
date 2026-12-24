import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  ActivateAccountInput,
  activateAccountSchema,
  ForgotPasswordInput,
  forgotPasswordSchema,
  LoginInput,
  loginSchema,
  ResetPasswordInput,
  resetPasswordSchema,
} from '@orgflow/shared';
import { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { AuthActor } from '../common/types/auth-context';
import { isLoopbackRequest } from '../common/utils/is-loopback-request';
import { AuthService } from './auth.service';
import { CsrfOriginGuard } from './guards/csrf.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

const REFRESH_COOKIE_NAME = 'orgflow_refresh';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Get('dev-session')
  async developmentSession(@Req() req: Request) {
    if (
      this.configService.get<string>('NODE_ENV') !== 'development' ||
      this.configService.get<boolean>('DEV_AUTH_BYPASS') !== true ||
      !isLoopbackRequest(req)
    ) {
      throw new ForbiddenException('Development auth bypass is unavailable.');
    }

    return { user: await this.authService.buildDevelopmentActor() };
  }

  private setRefreshCookie(res: Response, value: string): void {
    const isSecure = this.configService.get<boolean>('COOKIE_SECURE') ?? false;
    const ttlSeconds =
      this.configService.get<number>('JWT_REFRESH_TTL_SECONDS') ?? 604800;

    res.cookie(REFRESH_COOKIE_NAME, value, {
      httpOnly: true,
      secure: isSecure,
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: ttlSeconds * 1000,
    });
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/v1/auth',
    });
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    if ('requiresTotp' in result || 'requiresTotpSetup' in result) {
      return result;
    }

    this.setRefreshCookie(res, result.refreshCookieValue);
    return {
      accessToken: result.accessToken,
      mustEnroll2fa: result.mustEnroll2fa,
      user: result.user,
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(CsrfOriginGuard)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookieValue = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const result = await this.authService.refresh(cookieValue, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    this.setRefreshCookie(res, result.refreshCookieValue);
    return {
      accessToken: result.accessToken,
      mustEnroll2fa: result.mustEnroll2fa,
      user: result.user,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, CsrfOriginGuard)
  @ApiBearerAuth()
  async logout(
    @CurrentUser() actor: AuthActor,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(actor.sessionId, actor.id);
    this.clearRefreshCookie(res);
    return { success: true };
  }

  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async logoutAll(
    @CurrentUser() actor: AuthActor,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.revokeAllUserSessions(actor.id, actor.id);
    this.clearRefreshCookie(res);
    return { success: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  me(@CurrentUser() actor: AuthActor) {
    return actor;
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  sessions(@CurrentUser() actor: AuthActor) {
    return this.authService.listSessions(actor.id);
  }

  @Post('sessions/:id/revoke')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  revokeSession(
    @CurrentUser() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.authService.revokeSession(actor.id, id);
  }

  @Post('activate')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  activate(
    @Body(new ZodValidationPipe(activateAccountSchema)) body: ActivateAccountInput,
    @Req() req: Request,
  ) {
    return this.authService.activateAccount(body, { ipAddress: req.ip });
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput,
    @Req() req: Request,
  ) {
    return this.authService.forgotPassword(body, { ipAddress: req.ip });
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput,
    @Req() req: Request,
  ) {
    return this.authService.resetPassword(body, { ipAddress: req.ip });
  }

}
