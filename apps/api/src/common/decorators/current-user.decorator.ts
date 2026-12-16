import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthActor } from '../types/auth-context';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthActor => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthActor }>();
    return request.user;
  },
);
