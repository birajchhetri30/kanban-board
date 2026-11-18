import type { BoardDetail } from '@kanban/shared';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { api, queryKeys } from '../api/endpoints';
import { SocketFactoryContext, SocketProvider } from '../socket/SocketContext';
import { FakeSocket } from '../test/fakeSocket';
import { bob, makeBoard, titles } from '../test/fixtures';
import { mockApi } from '../test/render';
import { useBoardSync } from './useBoardSync';

const bobRef = { id: bob.id, name: bob.name };

/**
 * Renders the hook with board data already cached. With `withQuery`, an active board query
 * is mounted too (like BoardPage), so reloads really hit the (fake) API.
 */
function setup(socket = new FakeSocket(), { withQuery = false } = {}) {
  mockApi({ 'GET /boards/board-1': makeBoard() });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(queryKeys.board('board-1'), makeBoard());
  const onNotice = vi.fn();
  const onAccessLost = vi.fn();
  const onRemoteDelete = vi.fn();
  // Stable factory: a new function would make SocketProvider replace the socket.
  const factory = () => socket.asSocket();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <SocketFactoryContext.Provider value={factory}>
        <SocketProvider token="t">{children}</SocketProvider>
      </SocketFactoryContext.Provider>
    </QueryClientProvider>
  );
  const hook = renderHook(
    ({ boardId }: { boardId: string }) => {
      useQuery({
        queryKey: queryKeys.board(boardId),
        queryFn: () => api.getBoard(boardId),
        enabled: withQuery,
      });
      return useBoardSync(boardId, { onNotice, onAccessLost, onRemoteDelete });
    },
    { wrapper, initialProps: { boardId: 'board-1' } },
  );
  const board = () => queryClient.getQueryData<BoardDetail>(queryKeys.board('board-1'))!;
  return { hook, socket, board, onNotice, onAccessLost, onRemoteDelete, queryClient };
}

describe('useBoardSync', () => {
  it('moves a card right away and applies the server’s final position', async () => {
    const socket = new FakeSocket();
    socket.respond('moveCard', (p) => ({
      ok: true,
      data: {
        cardId: p.cardId,
        fromColumnId: 'col-todo',
        toColumnId: p.toColumnId,
        position: 1,
      },
    }));
    const { hook, board } = setup(socket);

    await act(() => hook.result.current.moveCard('a', 'col-doing', 5));
    expect(titles(board())[1]).toEqual(['d', 'a']);
    expect(socket.sentEvents('moveCard')).toEqual([
      { boardId: 'board-1', cardId: 'a', toColumnId: 'col-doing', position: 5 },
    ]);
  });

  it('undoes the move and shows the error when the server says no', async () => {
    const socket = new FakeSocket();
    socket.respond('moveCard', () => ({
      ok: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Viewers cannot move cards',
        correlationId: 'c',
      },
    }));
    const { hook, board, onNotice } = setup(socket);

    await act(() => hook.result.current.moveCard('a', 'col-done', 0));
    expect(titles(board())).toEqual([['a', 'b', 'c'], ['d'], []]);
    expect(onNotice).toHaveBeenCalledWith('Viewers cannot move cards', 'error');
  });

  it('reports a timeout and refuses to send while offline', async () => {
    const socket = new FakeSocket();
    socket.respond('updateCard', () => 'timeout');
    const { hook, onNotice } = setup(socket);

    await act(() => hook.result.current.updateCard('a', { title: 'x' }));
    expect(onNotice).toHaveBeenLastCalledWith(
      expect.stringContaining('did not respond'),
      'error',
    );

    act(() => socket.drop());
    await act(() => hook.result.current.deleteCard('a'));
    expect(onNotice).toHaveBeenLastCalledWith(
      expect.stringContaining('Not connected'),
      'error',
    );
  });

  it('tells the user when someone else moves a card they just moved', async () => {
    const { hook, socket, onNotice } = setup();
    await act(() => hook.result.current.moveCard('a', 'col-doing', 0));
    act(() =>
      socket.serverEmit('cardMoved', {
        cardId: 'a',
        fromColumnId: 'col-doing',
        toColumnId: 'col-done',
        position: 0,
        by: bobRef,
      }),
    );
    expect(onNotice).toHaveBeenCalledWith('Bob moved “Card A” after you');

    onNotice.mockClear();
    act(() =>
      socket.serverEmit('cardMoved', {
        cardId: 'b',
        fromColumnId: 'col-todo',
        toColumnId: 'col-done',
        position: 0,
        by: bobRef,
      }),
    );
    expect(onNotice).not.toHaveBeenCalled(); // card b wasn't moved by this user
  });

  it('numbers remote edits and reports remote deletes', async () => {
    const { hook, socket, board, onRemoteDelete } = setup();
    const a = board().columns[0].cards[0];
    act(() =>
      socket.serverEmit('cardUpdated', { card: { ...a, title: 'new' }, by: bobRef }),
    );
    expect(hook.result.current.lastRemoteEdit).toEqual({
      cardId: 'a',
      by: bobRef,
      seq: 1,
    });
    act(() =>
      socket.serverEmit('cardUpdated', { card: { ...a, title: 'newer' }, by: bobRef }),
    );
    expect(hook.result.current.lastRemoteEdit?.seq).toBe(2);

    act(() =>
      socket.serverEmit('cardDeleted', { cardId: 'a', columnId: 'col-todo', by: bobRef }),
    );
    expect(onRemoteDelete).toHaveBeenCalledWith('a', bobRef);
  });

  it('leaves the old board and joins the new one when the board changes', async () => {
    const { hook, socket } = setup();
    await waitFor(() => expect(socket.sentEvents('joinBoard')).toHaveLength(1));
    hook.rerender({ boardId: 'board-2' });
    expect(socket.sentEvents('leaveBoard')).toEqual([{ boardId: 'board-1' }]);
    await waitFor(() =>
      expect(socket.sentEvents('joinBoard')).toEqual([
        { boardId: 'board-1' },
        { boardId: 'board-2' },
      ]),
    );
  });

  it('restarts an in-flight load when a change arrives, so the change is not lost', async () => {
    const { socket, queryClient } = setup(new FakeSocket(), { withQuery: true });
    await waitFor(() => expect(socket.sentEvents('joinBoard')).toHaveLength(1));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    // From now on, hold every load until the test releases it.
    const releases: (() => void)[] = [];
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          releases.push(() => resolve(new Response(JSON.stringify(makeBoard()))));
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    act(() => socket.reconnect()); // rejoin → load starts and stays in flight
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const callsBefore = fetchMock.mock.calls.length;

    act(() =>
      socket.serverEmit('cardDeleted', { cardId: 'a', columnId: 'col-todo', by: bobRef }),
    );
    // The in-flight load was cancelled and a new one started.
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBefore));
    act(() => releases.forEach((release) => release()));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  });

  it('logs out when the socket is refused for an invalid token', async () => {
    const { socket } = setup();
    const listener = vi.fn();
    window.addEventListener('kanban:unauthorized', listener);
    act(() => socket.failToConnect('UNAUTHENTICATED'));
    expect(listener).toHaveBeenCalledTimes(1);
    act(() => socket.failToConnect('xhr poll error'));
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('kanban:unauthorized', listener);
  });
});
