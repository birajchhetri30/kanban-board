import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthUser } from './token.service.js';

export const IS_PUBLIC = 'isPublic';

/** Marks a route that doesn't need a token (register, login, health, metrics). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** The authenticated user, set on the request by JwtAuthGuard. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser =>
    ctx.switchToHttp().getRequest<{ user: AuthUser }>().user,
);
