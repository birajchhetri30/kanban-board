import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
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
}
