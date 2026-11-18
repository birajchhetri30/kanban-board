/**
 * Keeps a requested position inside `0..max`. Used for moves: `max` is the number of other
 * cards in the target column, so `max` itself means "at the end".
 */
export function clampPosition(requested: number, max: number): number {
  return Math.min(Math.max(requested, 0), max);
}
