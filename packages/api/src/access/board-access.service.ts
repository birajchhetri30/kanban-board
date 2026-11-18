import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Role } from '@kanban/shared';
import type { Knex } from 'knex';
import { KNEX } from '../database/database.module.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value);

/**
 * The single place that answers "what may this user do on this board?". Used by the REST
 * role guard and by the WebSocket gateway, so both paths follow the same rules.
 *
 * Roles are read from the database every time (never cached on a token or socket), so a
 * role change or removal takes effect on the user's very next action.
 */
@Injectable()
export class BoardAccessService {
  constructor(@Inject(KNEX) private readonly db: Knex) {}

  /** The user's role on the board, or `null` if they aren't a member (or it doesn't exist). */
  async getRole(boardId: string, userId: string): Promise<Role | null> {
    if (!isUuid(boardId)) return null;
    const row = await this.db('board_members')
      .where({ board_id: boardId, user_id: userId })
      .first<{ role: Role } | undefined>('role');
    return row?.role ?? null;
  }

  /**
   * Returns the user's role if it's one of `allowed`.
   * Not a member → 404, so outsiders can't tell whether a board exists.
   * A member without the right role → 403.
   */
  async requireRole(
    boardId: string,
    userId: string,
    allowed: readonly Role[],
  ): Promise<Role> {
    const role = await this.getRole(boardId, userId);
    if (!role) throw new NotFoundException('Board not found');
    if (!allowed.includes(role)) {
      throw new ForbiddenException(
        `This action needs one of these roles: ${allowed.join(', ')}`,
      );
    }
    return role;
  }
}
