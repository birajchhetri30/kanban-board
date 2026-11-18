import { describe, expect, it } from 'vitest';
import { makeBoard } from '../test/fixtures';
import { dropTarget } from './dropTarget';

describe('dropTarget', () => {
  const board = makeBoard(); // To Do [a, b, c], In Progress [d], Done []

  it('dropping on a card in the same column takes that card’s place', () => {
    expect(dropTarget(board, 'a', 'c')).toEqual({ toColumnId: 'col-todo', position: 2 });
    expect(dropTarget(board, 'c', 'a')).toEqual({ toColumnId: 'col-todo', position: 0 });
  });

  it('dropping on a card in another column goes before it', () => {
    expect(dropTarget(board, 'a', 'd')).toEqual({ toColumnId: 'col-doing', position: 0 });
  });

  it('dropping on a column goes to its end', () => {
    expect(dropTarget(board, 'a', 'col-done')).toEqual({
      toColumnId: 'col-done',
      position: 0,
    });
    expect(dropTarget(board, 'a', 'col-doing')).toEqual({
      toColumnId: 'col-doing',
      position: 1,
    });
    expect(dropTarget(board, 'a', 'col-todo')).toEqual({
      toColumnId: 'col-todo',
      position: 2,
    });
  });

  it('returns null when nothing would change', () => {
    expect(dropTarget(board, 'a', 'a')).toBeNull();
    expect(dropTarget(board, 'a', null)).toBeNull();
    expect(dropTarget(board, 'c', 'col-todo')).toBeNull(); // already last
    expect(dropTarget(board, 'zz', 'a')).toBeNull();
    expect(dropTarget(board, 'a', 'somewhere-else')).toBeNull();
  });
});
