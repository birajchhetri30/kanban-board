import type { BoardDetail, Card, Column, Role } from '@kanban/shared';

// Pure functions that apply one change to a board and return a new board (never mutate:
// React Query and React compare by reference). They follow the same rules as the server,
// positions are always 0..n-1 per column, so the client ends up where the server is.

const renumber = (column: Column, cards: Card[]): Column => ({
  ...column,
  cards: cards.map((card, position) => ({ ...card, columnId: column.id, position })),
});

export function findCard(board: BoardDetail, cardId: string): Card | undefined {
  for (const column of board.columns) {
    const card = column.cards.find((c) => c.id === cardId);
    if (card) return card;
  }
  return undefined;
}

/** Adds a card at its position. If it's already there (e.g. seen twice), it's replaced. */
export function addCard(board: BoardDetail, card: Card): BoardDetail {
  const without = removeCard(board, card.id);
  return {
    ...without,
    columns: without.columns.map((column) => {
      if (column.id !== card.columnId) return column;
      const cards = [...column.cards];
      cards.splice(Math.min(card.position, cards.length), 0, card);
      return renumber(column, cards);
    }),
  };
}

/** Moves a card to `position` in `toColumnId` (clamped), closing and opening gaps. */
export function moveCard(
  board: BoardDetail,
  move: { cardId: string; toColumnId: string; position: number },
): BoardDetail {
  const card = findCard(board, move.cardId);
  if (!card || !board.columns.some((c) => c.id === move.toColumnId)) return board;
  const without = removeCard(board, move.cardId);
  return {
    ...without,
    columns: without.columns.map((column) => {
      if (column.id !== move.toColumnId) return column;
      const cards = [...column.cards];
      const position = Math.min(Math.max(move.position, 0), cards.length);
      cards.splice(position, 0, card);
      return renumber(column, cards);
    }),
  };
}

/** Replaces a card's content (title, description, timestamps), keeping its place. */
export function updateCard(board: BoardDetail, card: Card): BoardDetail {
  return {
    ...board,
    columns: board.columns.map((column) => ({
      ...column,
      cards: column.cards.map((c) =>
        c.id === card.id
          ? {
              ...c,
              title: card.title,
              description: card.description,
              updatedAt: card.updatedAt,
            }
          : c,
      ),
    })),
  };
}

export function removeCard(board: BoardDetail, cardId: string): BoardDetail {
  return {
    ...board,
    columns: board.columns.map((column) =>
      column.cards.some((c) => c.id === cardId)
        ? renumber(
            column,
            column.cards.filter((c) => c.id !== cardId),
          )
        : column,
    ),
  };
}

export function setName(board: BoardDetail, name: string): BoardDetail {
  return { ...board, name };
}

export function setRole(board: BoardDetail, role: Role): BoardDetail {
  return { ...board, role };
}
