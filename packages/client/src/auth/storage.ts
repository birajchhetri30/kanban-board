import type { User } from '@kanban/shared';

/** What survives a page reload: the access token and who it belongs to. */
export interface StoredAuth {
  token: string;
  user: User;
}

export const AUTH_STORAGE_KEY = 'kanban.auth';

/**
 * The token lives in localStorage so a reload keeps you logged in, and so the socket
 * handshake can send it. Trade-off: any script running on the page could read it (XSS).
 * An httpOnly cookie would hide it from scripts but needs CSRF protection and cookie
 * handling on the socket; that's out of scope here.
 */
export function loadAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredAuth) : null;
  } catch {
    return null;
  }
}

export function saveAuth(auth: StoredAuth): void {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth));
}

export function clearAuth(): void {
  localStorage.removeItem(AUTH_STORAGE_KEY);
}

/** Fired when the server says the token is no longer valid; AuthProvider logs out. */
export const UNAUTHORIZED_EVENT = 'kanban:unauthorized';
