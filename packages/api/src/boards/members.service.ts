import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Member, Role } from '@kanban/shared';
import type { Knex } from 'knex';
import { UsersRepository } from '../auth/users.repository.js';
import { isUniqueViolation, KNEX } from '../database/database.module.js';

interface MemberRow {
  id: string;
  email: string;
  name: string;
  role: Role;
}

const toMember = (row: MemberRow): Member => ({
  user: { id: row.id, email: row.email, name: row.name },
  role: row.role,
});

// Owner first, then editors, then viewers.
const ROLE_ORDER = `CASE m.role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END`;

@Injectable()
export class MembersService {
  constructor(
    @Inject(KNEX) private readonly db: Knex,
    private readonly users: UsersRepository,
  ) {}

  async list(boardId: string): Promise<Member[]> {
    const rows = await this.db('board_members as m')
      .join('users as u', 'u.id', 'm.user_id')
      .where('m.board_id', boardId)
      .orderByRaw(`${ROLE_ORDER}, u.name`)
      .select<MemberRow[]>('u.id', 'u.email', 'u.name', 'm.role');
    return rows.map(toMember);
  }

  /** The ids of everyone on the board, the owner included. */
  async userIds(boardId: string): Promise<string[]> {
    return this.db('board_members').where({ board_id: boardId }).pluck('user_id');
  }

  /** Adds an existing account to the board by email. */
  async add(boardId: string, email: string, role: 'editor' | 'viewer'): Promise<Member> {
    const user = await this.users.findByEmail(email);
    if (!user) throw new NotFoundException('No account uses this email');
    try {
      await this.db('board_members').insert({
        board_id: boardId,
        user_id: user.id,
        role,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('This user is already a member of the board');
      }
      throw error;
    }
    return { user: { id: user.id, email: user.email, name: user.name }, role };
  }

  /** Changes a member's role between editor and viewer. The owner's role is fixed. */
  async changeRole(
    boardId: string,
    userId: string,
    role: 'editor' | 'viewer',
  ): Promise<Member> {
    await this.requireNonOwnerMember(boardId, userId);
    await this.db('board_members')
      .where({ board_id: boardId, user_id: userId })
      .update({ role });
    const member = (await this.list(boardId)).find((m) => m.user.id === userId);
    return member as Member;
  }

  /** Removes a member. The owner can't be removed (a board always has its owner). */
  async remove(boardId: string, userId: string): Promise<void> {
    await this.requireNonOwnerMember(boardId, userId);
    await this.db('board_members').where({ board_id: boardId, user_id: userId }).delete();
  }

  private async requireNonOwnerMember(boardId: string, userId: string): Promise<void> {
    const row = await this.db('board_members')
      .where({ board_id: boardId, user_id: userId })
      .first<{ role: Role } | undefined>('role');
    if (!row) throw new NotFoundException('This user is not a member of the board');
    if (row.role === 'owner') {
      throw new BadRequestException("The owner's role can't be changed or removed");
    }
  }
}
