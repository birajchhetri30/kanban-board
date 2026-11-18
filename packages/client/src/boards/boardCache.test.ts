import { describe, expect, it } from 'vitest';
import { card, makeBoard, titles } from '../test/fixtures';
import {
  addCard,
  findCard,
  moveCard,
  removeCard,
  setRole,
  updateCard,
} from './boardCache';

describe('boardCache', () => {
  describe('addCard', () => {
    it('adds at the given position and renumbers', () => {
      const board = addCard(makeBoard(), card('x', 'col-todo', 1));
      expect(titles(board)).toEqual([['a', 'x', 'b', 'c'], ['d'], []]);
      expect(board.columns[0].cards.map((c) => c.position)).toEqual([0, 1, 2, 3]);
    });

    it('adds at the end when the position is past the end', () => {
      expect(titles(addCard(makeBoard(), card('x', 'col-done', 9)))[2]).toEqual(['x']);
    });

    it('replaces a card it already has instead of duplicating it', () => {
      const board = addCard(makeBoard(), { ...card('a', 'col-todo', 0), title: 'new' });
      expect(titles(board)[0]).toEqual(['a', 'b', 'c']);
      expect(findCard(board, 'a')?.title).toBe('new');
    });
  });

  describe('moveCard', () => {
    it('moves down within a column', () => {
      const board = moveCard(makeBoard(), {
        cardId: 'a',
        toColumnId: 'col-todo',
        position: 2,
      });
      expect(titles(board)[0]).toEqual(['b', 'c', 'a']);
    });

    it('moves up within a column', () => {
      const board = moveCard(makeBoard(), {
        cardId: 'c',
        toColumnId: 'col-todo',
        position: 0,
      });
      expect(titles(board)[0]).toEqual(['c', 'a', 'b']);
    });

    it('moves to another column and updates columnId and positions', () => {
      const board = moveCard(makeBoard(), {
        cardId: 'b',
        toColumnId: 'col-doing',
        position: 0,
      });
      expect(titles(board)).toEqual([['a', 'c'], ['b', 'd'], []]);
      expect(findCard(board, 'b')).toMatchObject({ columnId: 'col-doing', position: 0 });
      expect(findCard(board, 'c')?.position).toBe(1);
    });

    it('clamps positions like the server does', () => {
      const toEnd = moveCard(makeBoard(), {
        cardId: 'a',
        toColumnId: 'col-doing',
        position: 99,
      });
      expect(titles(toEnd)[1]).toEqual(['d', 'a']);
      const toStart = moveCard(makeBoard(), {
        cardId: 'd',
        toColumnId: 'col-todo',
        position: -4,
      });
      expect(titles(toStart)[0]).toEqual(['d', 'a', 'b', 'c']);
    });

    it('returns the same board for an unknown card or column', () => {
      const board = makeBoard();
      expect(moveCard(board, { cardId: 'zz', toColumnId: 'col-todo', position: 0 })).toBe(
        board,
      );
      expect(moveCard(board, { cardId: 'a', toColumnId: 'nope', position: 0 })).toBe(
        board,
      );
    });

    it('never mutates the original board', () => {
      const board = makeBoard();
      moveCard(board, { cardId: 'a', toColumnId: 'col-done', position: 0 });
      expect(titles(board)).toEqual([['a', 'b', 'c'], ['d'], []]);
    });
  });

  it('updateCard changes content but keeps the place', () => {
    const changed = {
      ...card('b', 'col-done', 5),
      title: 'Renamed',
      description: 'Details',
      updatedAt: 'later',
    };
    const board = updateCard(makeBoard(), changed);
    expect(findCard(board, 'b')).toMatchObject({
      title: 'Renamed',
      description: 'Details',
      updatedAt: 'later',
      columnId: 'col-todo',
      position: 1,
    });
  });

  it('removeCard closes the gap', () => {
    const board = removeCard(makeBoard(), 'a');
    expect(board.columns[0].cards.map((c) => [c.id, c.position])).toEqual([
      ['b', 0],
      ['c', 1],
    ]);
    expect(removeCard(board, 'unknown').columns[1]).toBe(board.columns[1]);
  });

  it('setRole and findCard', () => {
    expect(setRole(makeBoard(), 'viewer').role).toBe('viewer');
    expect(findCard(makeBoard(), 'd')?.title).toBe('Card D');
    expect(findCard(makeBoard(), 'zz')).toBeUndefined();
  });
});
