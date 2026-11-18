import type { BoardDetail } from '@kanban/shared';
import { findCard } from './boardCache';

/**
 * Where a dragged card should go, from what it was dropped on:
 * - on another card → that card's column, at that card's index,
 * - on a column (its empty area) → the end of that column.
 * Returns null when the drop changes nothing.
 */
export function dropTarget(
  board: BoardDetail,
  activeId: string,
  overId: string | null,
): { toColumnId: string; position: number } | null {
  const card = findCard(board, activeId);
  if (!card || !overId || overId === activeId) return null;

  const overCard = findCard(board, overId);
  let target: { toColumnId: string; position: number } | null = null;
  if (overCard) {
    target = { toColumnId: overCard.columnId, position: overCard.position };
  } else {
    const column = board.columns.find((c) => c.id === overId);
    if (column) {
      const sameColumn = column.id === card.columnId;
      target = {
        toColumnId: column.id,
        position: sameColumn ? column.cards.length - 1 : column.cards.length,
      };
    }
  }

  if (!target) return null;
  if (target.toColumnId === card.columnId && target.position === card.position)
    return null;
  return target;
}
