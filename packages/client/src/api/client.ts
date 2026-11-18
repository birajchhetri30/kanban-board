import type { ApiError, ErrorCode } from '@kanban/shared';
import { loadAuth, UNAUTHORIZED_EVENT } from '../auth/storage';

/** A failed API call, carrying the server's error code and message. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly correlationId?: string;

  constructor(status: number, code: ErrorCode, message: string, correlationId?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.correlationId = correlationId;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
}

/**
 * Calls the REST API (`/api/...`, proxied to the server) with the stored token.
 * Errors come back as ApiRequestError. A 401 on an authenticated call means the token
 * expired or was revoked, so the app is told to log out.
 */
export async function apiFetch<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const token = loadAuth()?.token;
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiRequestError(
      0,
      'INTERNAL',
      'Cannot reach the server. Check your connection.',
    );
  }

  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as unknown;

  if (!response.ok) {
    if (response.status === 401 && token)
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    const error = data as Partial<ApiError> | null;
    throw new ApiRequestError(
      response.status,
      error?.code ?? 'INTERNAL',
      error?.message ?? `Request failed (${response.status})`,
      error?.correlationId,
    );
  }
  return data as T;
}

/** A readable message for any error (used in forms and notices). */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong';
}
