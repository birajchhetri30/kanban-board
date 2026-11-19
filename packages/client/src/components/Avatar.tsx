import type { UserRef } from '@kanban/shared';

/** Up to two initials: "Alice Smith" → "AS". */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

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

/**
 * A round badge with someone's initials (full name on hover). `decorative` hides it from
 * screen readers when the name is already written next to it.
 */
export function Avatar({
  user,
  title = user.name,
  as: Tag = 'span',
  decorative = false,
}: {
  user: UserRef;
  title?: string;
  as?: 'span' | 'li';
  decorative?: boolean;
}) {
  return (
    <Tag
      className={`avatar ${toneClass(user.id)}`}
      title={title}
      aria-hidden={decorative || undefined}
    >
      {initials(user.name)}
    </Tag>
  );
}
