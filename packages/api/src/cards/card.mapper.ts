import type { Card } from '@kanban/shared';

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

/** Database row (snake_case, Date) → API object (camelCase, ISO strings). */
export const toCard = (row: CardRow): Card => ({
  id: row.id,
  columnId: row.column_id,
  title: row.title,
  description: row.description,
  position: row.position,
  createdAt: row.created_at.toISOString(),
  updatedAt: row.updated_at.toISOString(),
});
