import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { routes } from '../App';
import { AuthProvider } from '../auth/AuthContext';
import { saveAuth, type StoredAuth } from '../auth/storage';
import { NoticeProvider } from '../notices/NoticeContext';
import { SocketFactoryContext } from '../socket/SocketContext';
import { FakeSocket } from './fakeSocket';
import { aliceAuth } from './fixtures';

type Reply = unknown | ((body: unknown) => unknown);
type ApiRoutes = Record<string, Reply | { status: number; body: unknown }>;

/**
 * Replaces fetch with a tiny fake API: keys are "METHOD /path" (without /api).
 * A value is the JSON body, a function of the request body, or `{ status, body }`.
 */
export function mockApi(apiRoutes: ApiRoutes) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url.replace(/^\/api/, '')}`;
    if (!(key in apiRoutes)) {
      return new Response(
        JSON.stringify({ code: 'NOT_FOUND', message: `No mock for ${key}` }),
        {
          status: 404,
        },
      );
    }
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    let reply = apiRoutes[key];
    if (typeof reply === 'function') reply = (reply as (b: unknown) => unknown)(body);
    const isStatus =
      typeof reply === 'object' && reply !== null && 'status' in reply && 'body' in reply;
    const status = isStatus ? (reply as { status: number }).status : 200;
    const json = isStatus ? (reply as { body: unknown }).body : reply;
    return status === 204
      ? new Response(null, { status })
      : new Response(JSON.stringify(json), { status });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Renders the whole app at `path`, logged in as `auth` (or logged out with null). */
export function renderApp(
  path: string,
  {
    socket = new FakeSocket(),
    auth = aliceAuth,
  }: { socket?: FakeSocket; auth?: StoredAuth | null } = {},
) {
  if (auth) saveAuth(auth);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <SocketFactoryContext.Provider value={() => socket.asSocket()}>
        <AuthProvider>
          <NoticeProvider>
            <RouterProvider router={router} />
          </NoticeProvider>
        </AuthProvider>
      </SocketFactoryContext.Provider>
    </QueryClientProvider>,
  );
  return { ...view, socket, router, queryClient, user: userEvent.setup() };
}
