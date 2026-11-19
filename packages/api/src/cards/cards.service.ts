import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Card, CardMove } from '@kanban/shared';
import type { Knex } from 'knex';
import type { AuthUser } from '../auth/token.service.js';
import { KNEX } from '../database/database.module.js';
import { type CardRow, toCard } from './card.mapper.js';
import type { CreateCardDto, MoveCardDto, UpdateCardDto } from './dto.js';
import { clampPosition } from './position.js';

/**
 * Card changes. Positions inside a column are always 0..n-1 (see docs/data-model.md).
 *
 * Anything that changes positions first locks the board's column rows, so changes to the
 * same board run one after another. That keeps positions consistent and makes "last write
 * wins" mean "the change the server processed last".
 *
 * Access (role) is checked by the caller: the REST guard or the gateway.
 */
@Injectable()
export class CardsService {
  constructor(@Inject(KNEX) private readonly db: Knex) {}

  async create(boardId: string, actor: AuthUser, dto: CreateCardDto): Promise<Card> {
    return this.db.transaction(async (trx) => {
      await this.lockBoard(trx, boardId);
      await this.requireColumn(trx, boardId, dto.columnId);
      const position = await this.countCards(trx, dto.columnId);
      const [row] = await trx<CardRow>('cards')
        .insert({
          column_id: dto.columnId,
          title: dto.title,
          description: dto.description ?? '',
          position,
          created_by: actor.id,
        })
        .returning('*');
      return toCard(row, { id: actor.id, name: actor.name });
    });
  }

  async update(boardId: string, cardId: string, dto: UpdateCardDto): Promise<Card> {
    if (dto.title === undefined && dto.description === undefined) {
      throw new BadRequestException('Provide a title or a description to update');
    }
    const [row] = await this.db<CardRow>('cards')
      .where('id', cardId)
      .whereIn('column_id', this.boardColumnIds(boardId))
      .update({
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.description !== undefined && { description: dto.description }),
        updated_at: this.db.fn.now() as unknown as Date,
      })
      .returning('*');
    if (!row) throw new NotFoundException('Card not found');
    const creator = row.created_by
      ? await this.db('users')
          .where({ id: row.created_by })
          .first<{ name: string }>('name')
      : undefined;
    return toCard(
      row,
      creator && row.created_by ? { id: row.created_by, name: creator.name } : null,
    );
  }

  async move(boardId: string, cardId: string, dto: MoveCardDto): Promise<CardMove> {
    return this.db.transaction(async (trx) => {
      await this.lockBoard(trx, boardId);
      const card = await this.findCard(trx, boardId, cardId);
      await this.requireColumn(trx, boardId, dto.toColumnId);

      const from = card.column_id;
      const to = dto.toColumnId;
      const oldPos = card.position;
      // Other cards in the target column (the card itself doesn't count when staying put).
      const others = (await this.countCards(trx, to)) - (from === to ? 1 : 0);
      const newPos = clampPosition(dto.position, others);

      if (from === to) {
        if (newPos > oldPos) {
          // Moving down: cards between the old and new place move up by one.
          await trx('cards')
            .where('column_id', from)
            .where('position', '>', oldPos)
            .where('position', '<=', newPos)
            .decrement('position', 1);
        } else if (newPos < oldPos) {
          // Moving up: cards between the new and old place move down by one.
          await trx('cards')
            .where('column_id', from)
            .where('position', '>=', newPos)
            .where('position', '<', oldPos)
            .increment('position', 1);
        }
      } else {
        // Close the gap in the source column, open one in the target column.
        await trx('cards')
          .where('column_id', from)
          .where('position', '>', oldPos)
          .decrement('position', 1);
        await trx('cards')
          .where('column_id', to)
          .where('position', '>=', newPos)
          .increment('position', 1);
      }

      await trx('cards')
        .where('id', cardId)
        .update({ column_id: to, position: newPos, updated_at: trx.fn.now() });

      return { cardId, fromColumnId: from, toColumnId: to, position: newPos };
    });
  }

  /** Deletes the card and closes the gap it leaves. Returns the column it was in. */
  async remove(
    boardId: string,
    cardId: string,
  ): Promise<{ cardId: string; columnId: string }> {
    return this.db.transaction(async (trx) => {
      await this.lockBoard(trx, boardId);
      const card = await this.findCard(trx, boardId, cardId);
      await trx('cards').where('id', cardId).delete();
      await trx('cards')
        .where('column_id', card.column_id)
        .where('position', '>', card.position)
        .decrement('position', 1);
      return { cardId, columnId: card.column_id };
    });
  }

  /** Locks the board's columns until the transaction ends (always in the same order). */
  private async lockBoard(trx: Knex.Transaction, boardId: string): Promise<void> {
    const columns = await trx('columns')
      .where('board_id', boardId)
      .orderBy('position')
      .forUpdate()
      .select('id');
    if (columns.length === 0) throw new NotFoundException('Board not found');
  }

  private async requireColumn(trx: Knex.Transaction, boardId: string, columnId: string) {
    const column = await trx('columns')
      .where({ id: columnId, board_id: boardId })
      .first('id');
    if (!column)
      throw new BadRequestException('The column does not belong to this board');
  }

  private async findCard(trx: Knex.Transaction, boardId: string, cardId: string) {
    const card = await trx<CardRow>('cards')
      .where('id', cardId)
      .whereIn('column_id', this.boardColumnIds(boardId))
      .first();
    if (!card) throw new NotFoundException('Card not found');
    return card;
  }

  private async countCards(trx: Knex.Transaction, columnId: string): Promise<number> {
    const result = await trx('cards')
      .where('column_id', columnId)
      .count({ count: '*' })
      .first();
    return Number(result?.count ?? 0);
  }

  private boardColumnIds(boardId: string) {
    return this.db('columns').where('board_id', boardId).select('id');
  }
}
