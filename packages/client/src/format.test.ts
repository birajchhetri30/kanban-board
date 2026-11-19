import { describe, expect, it } from 'vitest';
import { formatDate, timeAgo } from './format';

describe('timeAgo', () => {
  const now = new Date('2026-11-20T12:00:00Z').getTime();
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it('rounds down to the largest whole unit', () => {
    expect(timeAgo(ago(20_000), now)).toBe('just now');
    expect(timeAgo(ago(5 * 60_000 + 30_000), now)).toBe('5 min ago');
    expect(timeAgo(ago(3 * 3_600_000 + 59 * 60_000), now)).toBe('3 h ago');
    expect(timeAgo(ago(2 * 86_400_000), now)).toBe('2 d ago');
  });

  it('shows the date once it is a week old', () => {
    const old = ago(10 * 86_400_000);
    expect(timeAgo(old, now)).toBe(formatDate(old));
  });

  it('treats a time slightly in the future (clock skew) as just now', () => {
    expect(timeAgo(new Date(now + 5_000).toISOString(), now)).toBe('just now');
  });
});
