// Number of colour tones defined in styles.css (.tone-0 … .tone-5).
const TONES = 6;

/**
 * A stable colour class for an id: the same user (or board) gets the same colour
 * everywhere it appears.
 */
export function toneClass(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `tone-${hash % TONES}`;
}
