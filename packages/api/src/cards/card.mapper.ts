import type { Card, UserRef } from '@kanban/shared';

export interface CardRow {
  id: string;
  column_id: string;
  title: string;
  description: string;
  position: number;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Database row (snake_case, Date) → API object (camelCase, ISO strings).
 * `creator` is the user in `created_by` (looked up by the caller), or null if the
 * account was deleted.
 */
export const toCard = (row: CardRow, creator: UserRef | null): Card => ({
  id: row.id,
  columnId: row.column_id,
  title: row.title,
  description: row.description,
  position: row.position,
  createdBy: creator,
  createdAt: row.created_at.toISOString(),
  updatedAt: row.updated_at.toISOString(),
});

/** A card row joined with its creator's name (`creator_name`, null without one). */
export type CardRowWithCreator = CardRow & { creator_name: string | null };

export const toCardWithCreator = (row: CardRowWithCreator): Card =>
  toCard(
    row,
    row.created_by && row.creator_name !== null
      ? { id: row.created_by, name: row.creator_name }
      : null,
  );
