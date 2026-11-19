import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { BoardDetail, BoardSummary, Role } from '@kanban/shared';
import type { Knex } from 'knex';
import { type CardRowWithCreator, toCardWithCreator } from '../cards/card.mapper.js';
import { KNEX } from '../database/database.module.js';

/** Every board gets these columns, in this order. Columns are fixed in this version. */
export const DEFAULT_COLUMNS = ['To Do', 'In Progress', 'Done'] as const;

interface BoardRow {
  id: string;
  name: string;
  created_at: Date;
  updated_at: Date;
}

const toSummary = (row: BoardRow, role: Role): BoardSummary => ({
  id: row.id,
  name: row.name,
  role,
  createdAt: row.created_at.toISOString(),
  updatedAt: row.updated_at.toISOString(),
});

@Injectable()
export class BoardsService {
  constructor(@Inject(KNEX) private readonly db: Knex) {}

  /** Boards the user is a member of, most recently updated first. */
  async listForUser(userId: string): Promise<BoardSummary[]> {
    const rows = await this.db('boards as b')
      .join('board_members as m', 'm.board_id', 'b.id')
      .where('m.user_id', userId)
      .orderBy('b.updated_at', 'desc')
      .select<(BoardRow & { role: Role })[]>('b.*', 'm.role');
    return rows.map((row) => toSummary(row, row.role));
  }

  /** Creates the board, the owner membership and the default columns, all or nothing. */
  async create(userId: string, name: string): Promise<BoardSummary> {
    return this.db.transaction(async (trx) => {
      const [board] = await trx<BoardRow>('boards').insert({ name }).returning('*');
      await trx('board_members').insert({
        board_id: board.id,
        user_id: userId,
        role: 'owner',
      });
      await trx('columns').insert(
        DEFAULT_COLUMNS.map((columnName, position) => ({
          board_id: board.id,
          name: columnName,
          position,
        })),
      );
      return toSummary(board, 'owner');
    });
  }

  /** The board with its columns and cards in order. Access is checked by the caller. */
  async getDetail(boardId: string, role: Role): Promise<BoardDetail> {
    const board = await this.db<BoardRow>('boards').where({ id: boardId }).first();
    if (!board) throw new NotFoundException('Board not found');

    const columns = await this.db('columns')
      .where({ board_id: boardId })
      .orderBy('position')
      .select<{ id: string; name: string; position: number }[]>('id', 'name', 'position');
    const cards = await this.db('cards as c')
      .join('columns as col', 'col.id', 'c.column_id')
      .leftJoin('users as u', 'u.id', 'c.created_by')
      .where('col.board_id', boardId)
      .orderBy([{ column: 'c.column_id' }, { column: 'c.position' }])
      .select<CardRowWithCreator[]>('c.*', 'u.name as creator_name');

    return {
      ...toSummary(board, role),
      columns: columns.map((column) => ({
        ...column,
        cards: cards
          .filter((card) => card.column_id === column.id)
          .map(toCardWithCreator),
      })),
    };
  }

  async rename(boardId: string, name: string, role: Role): Promise<BoardSummary> {
    const [board] = await this.db<BoardRow>('boards')
      .where({ id: boardId })
      .update({ name, updated_at: this.db.fn.now() as unknown as Date })
      .returning('*');
    if (!board) throw new NotFoundException('Board not found');
    return toSummary(board, role);
  }

  /** Deletes the board. Columns, cards and memberships go with it (ON DELETE CASCADE). */
  async remove(boardId: string): Promise<void> {
    const deleted = await this.db('boards').where({ id: boardId }).delete();
    if (!deleted) throw new NotFoundException('Board not found');
  }
}
