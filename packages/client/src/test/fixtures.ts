import type { BoardDetail, Card, Role, User } from '@kanban/shared';

export const alice: User = {
  id: 'u-alice',
  email: 'alice@example.com',
  name: 'Alice Smith',
};
export const bob: User = { id: 'u-bob', email: 'bob@example.com', name: 'Bob' };

export const aliceAuth = { token: 'token-alice', user: alice };

const time = '2026-11-20T10:00:00.000Z';

export function card(id: string, columnId: string, position: number, title = id): Card {
  return {
    id,
    columnId,
    title,
    description: '',
    position,
    createdBy: { id: alice.id, name: alice.name },
    createdAt: time,
    updatedAt: time,
  };
}

/** A board with three columns: To Do [a, b, c], In Progress [d], Done []. */
export function makeBoard(role: Role = 'owner'): BoardDetail {
  return {
    id: 'board-1',
    name: 'Sprint 1',
    role,
    createdAt: time,
    updatedAt: time,
    columns: [
      {
        id: 'col-todo',
        name: 'To Do',
        position: 0,
        cards: [
          card('a', 'col-todo', 0, 'Card A'),
          card('b', 'col-todo', 1, 'Card B'),
          card('c', 'col-todo', 2, 'Card C'),
        ],
      },
      {
        id: 'col-doing',
        name: 'In Progress',
        position: 1,
        cards: [card('d', 'col-doing', 0, 'Card D')],
      },
      { id: 'col-done', name: 'Done', position: 2, cards: [] },
    ],
  };
}

/** Card titles per column, in order: a compact way to assert ordering. */
export const titles = (board: BoardDetail) =>
  board.columns.map((column) => column.cards.map((c) => c.id));
