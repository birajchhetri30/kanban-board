import { describe, expect, it, vi } from 'vitest';
import { saveAuth, UNAUTHORIZED_EVENT } from '../auth/storage';
import { aliceAuth } from '../test/fixtures';
import { mockApi } from '../test/render';
import { ApiRequestError, apiFetch, errorMessage } from './client';

describe('apiFetch', () => {
  it('sends JSON with the stored token to /api', async () => {
    saveAuth(aliceAuth);
    const fetchMock = mockApi({ 'POST /boards': (body: unknown) => ({ echoed: body }) });

    await expect(
      apiFetch('/boards', { method: 'POST', body: { name: 'x' } }),
    ).resolves.toEqual({
      echoed: { name: 'x' },
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/boards');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer token-alice',
    });
  });

  it('sends no auth header when logged out, and returns undefined for 204', async () => {
    const fetchMock = mockApi({ 'DELETE /boards/1': { status: 204, body: null } });
    await expect(apiFetch('/boards/1', { method: 'DELETE' })).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({});
  });

  it('throws ApiRequestError with the server’s code and message', async () => {
    mockApi({
      'GET /boards/x': {
        status: 404,
        body: { code: 'NOT_FOUND', message: 'Board not found', correlationId: 'c-1' },
      },
    });
    const error = await apiFetch('/boards/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Board not found',
      correlationId: 'c-1',
    });
  });

  it('falls back to a generic error when the body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('oops', { status: 502 })),
    );
    await expect(apiFetch('/x')).rejects.toMatchObject({
      code: 'INTERNAL',
      message: 'Request failed (502)',
    });
  });

  it('reports a network failure in plain words', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await expect(apiFetch('/x')).rejects.toMatchObject({ status: 0 });
  });

  it('asks the app to log out on a 401 when a token was sent', async () => {
    saveAuth(aliceAuth);
    mockApi({
      'GET /auth/me': { status: 401, body: { code: 'UNAUTHENTICATED', message: 'no' } },
    });
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);
    await expect(apiFetch('/auth/me')).rejects.toThrow('no');
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });
});

describe('errorMessage', () => {
  it('reads Error messages and has a fallback', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
    expect(errorMessage('weird')).toBe('Something went wrong');
  });
});
