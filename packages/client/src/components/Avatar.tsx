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

// Number of avatar colours defined in styles.css (.avatar-0 … .avatar-5).
const AVATAR_COLOURS = 6;

/** The same user gets the same colour everywhere (header, presence, members). */
function colourIndex(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % AVATAR_COLOURS;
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
      className={`avatar avatar-${colourIndex(user.id)}`}
      title={title}
      aria-hidden={decorative || undefined}
    >
      {initials(user.name)}
    </Tag>
  );
}
