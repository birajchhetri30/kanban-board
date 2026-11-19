import type { UserRef } from '@kanban/shared';
import { toneClass } from './tone';

/** Up to two initials: "Alice Smith" → "AS". */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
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
