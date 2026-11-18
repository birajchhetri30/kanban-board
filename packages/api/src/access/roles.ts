import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@kanban/shared';
import type { AuthUser } from '../auth/token.service.js';
import { BoardAccessService } from './board-access.service.js';

const ROLES_KEY = 'boardRoles';

/**
 * Which board roles may call a route, e.g. `@Roles('owner', 'editor')`.
 * The board comes from the `:boardId` route parameter.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

interface BoardRequest {
  user: AuthUser;
  params: { boardId?: string };
  boardRole?: Role;
}

/** Enforces `@Roles()`. Routes without the decorator are not affected. */
@Injectable()
export class BoardRoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: BoardAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles) return true;

    const req = context.switchToHttp().getRequest<BoardRequest>();
    req.boardRole = await this.access.requireRole(
      req.params.boardId ?? '',
      req.user.id,
      roles,
    );
    return true;
  }
}

/** The caller's role on the board, set by BoardRoleGuard. */
export const BoardRole = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Role =>
    ctx.switchToHttp().getRequest<BoardRequest>().boardRole as Role,
);
