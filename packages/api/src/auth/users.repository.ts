import { Inject, Injectable } from '@nestjs/common';
import type { User } from '@kanban/shared';
import type { Knex } from 'knex';
import { KNEX } from '../database/database.module.js';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
}

export interface UserWithHash extends User {
  passwordHash: string;
}

const toUser = (row: UserRow): User => ({ id: row.id, email: row.email, name: row.name });

@Injectable()
export class UsersRepository {
  constructor(@Inject(KNEX) private readonly db: Knex) {}

  async create(email: string, name: string, passwordHash: string): Promise<User> {
    const [row] = await this.db<UserRow>('users')
      .insert({ email, name, password_hash: passwordHash })
      .returning(['id', 'email', 'name', 'password_hash']);
    return toUser(row);
  }

  async findByEmail(email: string): Promise<UserWithHash | undefined> {
    const row = await this.db<UserRow>('users').where({ email }).first();
    return row && { ...toUser(row), passwordHash: row.password_hash };
  }

  async findById(id: string): Promise<User | undefined> {
    const row = await this.db<UserRow>('users').where({ id }).first();
    return row && toUser(row);
  }
}
