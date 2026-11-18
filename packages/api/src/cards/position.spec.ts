import { clampPosition } from './position.js';

describe('clampPosition', () => {
  it.each([
    [2, 5, 2], // inside the range: unchanged
    [0, 5, 0], // the start
    [5, 5, 5], // max means "at the end"
    [9, 5, 5], // too large → the end
    [-3, 5, 0], // negative → the start
    [4, 0, 0], // empty column → position 0
  ])('clampPosition(%i, %i) = %i', (requested, max, expected) => {
    expect(clampPosition(requested, max)).toBe(expected);
  });
});
