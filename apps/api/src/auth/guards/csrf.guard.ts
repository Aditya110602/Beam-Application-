import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Injectable()
export class CsrfOriginGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const origin = request.headers.origin;
    const allowedOrigins = (
      this.configService.get<string>('CORS_ORIGINS') ?? 'http://localhost:3000'
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (origin && !allowedOrigins.includes(origin)) {
      throw new ForbiddenException('Origin not allowed by CSRF policy');
    }

    return true;
  }
}
