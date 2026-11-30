import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ACTIVITY_MS } from '../boards/useBoardSync';
import { FakeSocket } from '../test/fakeSocket';
import { alice, bob, card, makeBoard } from '../test/fixtures';
import { mockApi, renderApp } from '../test/render';

const bobRef = { id: bob.id, name: bob.name };

function setup(
  role: 'owner' | 'editor' | 'viewer' = 'owner',
  extra = {},
  socket = new FakeSocket(),
) {
  const fetchMock = mockApi({
    'GET /boards/board-1': makeBoard(role),
    'GET /boards': [],
    'GET /boards/board-1/members': [
      { user: alice, role: 'owner' },
      { user: bob, role: 'editor' },
    ],
    ...extra,
  });
  const app = renderApp('/boards/board-1', { socket });
  return { ...app, fetchMock };
}

const column = (name: string) => within(screen.getByRole('region', { name }));
const boardLoads = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.filter(([url]) => url === '/api/boards/board-1').length;

describe('BoardPage', () => {
  it('shows the columns and cards in order and joins the board', async () => {
    const { socket } = setup();
    expect(await screen.findByRole('heading', { name: 'Sprint 1' })).toBeInTheDocument();
    expect(document.title).toBe('Sprint 1 · Kanban Board');
    // Progress counts the last column (Done) against every card on the board.
    expect(
      screen.getByText(
        (_, el) => el?.textContent === '0 of 4 cards done' && el.tagName === 'SPAN',
      ),
    ).toBeInTheDocument();
    expect(
      column('To Do')
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringContaining('Card A'),
      expect.stringContaining('Card B'),
      expect.stringContaining('Card C'),
    ]);
    expect(column('Done').queryAllByRole('listitem')).toHaveLength(0);
    // Each card shows who added it.
    expect(column('To Do').getAllByTitle('Added by Alice Smith')).toHaveLength(3);
    expect(socket.sentEvents('joinBoard')).toEqual([{ boardId: 'board-1' }]);
  });

  it('filters cards by text and shows how many match', async () => {
    const { user } = setup();
    await screen.findByRole('heading', { name: 'Sprint 1' });
    await user.type(screen.getByLabelText('Filter cards'), 'card b');
    expect(column('To Do').getAllByRole('listitem')).toHaveLength(1);
    expect(column('To Do').getByText('1/3')).toBeInTheDocument();
    expect(column('In Progress').getByText('No matching cards')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Filter cards'));
    expect(column('To Do').getAllByRole('listitem')).toHaveLength(3);
  });

  it('is read-only for viewers', async () => {
    setup('viewer');
    await screen.findByRole('heading', { name: 'Sprint 1' });
    expect(screen.getByText(/You are a viewer/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a card' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Move card/ })).not.toBeInTheDocument();
  });

  it('shows changes made by other people as they happen', async () => {
    const { socket, queryClient, fetchMock } = setup();
    await screen.findByText('Card A');
    // Let the reload after joining finish (the fake API doesn't know about these changes).
    await waitFor(() => expect(boardLoads(fetchMock)).toBe(2));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    act(() =>
      socket.serverEmit('cardCreated', {
        card: card('x', 'col-done', 0, 'From Bob'),
        by: bobRef,
      }),
    );
    expect(await column('Done').findByText('From Bob')).toBeInTheDocument();

    act(() =>
      socket.serverEmit('cardMoved', {
        cardId: 'a',
        fromColumnId: 'col-todo',
        toColumnId: 'col-doing',
        position: 1,
        by: bobRef,
      }),
    );
    expect(await column('In Progress').findByText('Card A')).toBeInTheDocument();

    act(() =>
      socket.serverEmit('cardUpdated', {
        card: { ...card('b', 'col-todo', 0), title: 'B renamed' },
        by: bobRef,
      }),
    );
    expect(await screen.findByText('B renamed')).toBeInTheDocument();

    act(() =>
      socket.serverEmit('cardDeleted', { cardId: 'c', columnId: 'col-todo', by: bobRef }),
    );
    await waitFor(() => expect(screen.queryByText('Card C')).not.toBeInTheDocument());
  });

  it('highlights a card someone else changed, with their avatar, for a few seconds', async () => {
    const { socket } = setup();
    await screen.findByText('Card A');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      act(() =>
        socket.serverEmit('cardMoved', {
          cardId: 'a',
          fromColumnId: 'col-todo',
          toColumnId: 'col-doing',
          position: 1,
          by: bobRef,
        }),
      );
      const badge = await screen.findByTitle('Bob moved this card');
      expect(badge.closest('li')).toHaveClass('card-live');

      act(() => vi.advanceTimersByTime(ACTIVITY_MS));
      expect(screen.queryByTitle('Bob moved this card')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('adds a card through the socket and shows the acknowledged card', async () => {
    const { socket, user } = setup();
    socket.respond('createCard', (p) => ({
      ok: true,
      data: { card: card('new', p.columnId, 0, p.title) },
    }));
    await screen.findByText('Card A');

    await user.click(column('Done').getByRole('button', { name: 'Add a card' }));
    await user.type(screen.getByLabelText('New card in Done'), 'Ship it{Enter}');

    expect(socket.sentEvents('createCard')).toEqual([
      { boardId: 'board-1', columnId: 'col-done', title: 'Ship it' },
    ]);
    expect(await column('Done').findByText('Ship it')).toBeInTheDocument();
  });

  it('shows presence and a reconnecting banner; after reconnecting it rejoins and reloads', async () => {
    const { socket, fetchMock } = setup();
    socket.respond('joinBoard', () => ({
      ok: true,
      data: { presence: [alice, bobRef] },
    }));
    await screen.findByText('Card A');
    act(() =>
      socket.serverEmit('presence', { boardId: 'board-1', users: [alice, bobRef] }),
    );
    expect(screen.getByTitle('Alice Smith (you)')).toHaveTextContent('AS');
    expect(screen.getByTitle('Bob')).toBeInTheDocument();

    act(() => socket.drop());
    expect(await screen.findByText(/Reconnecting/)).toBeInTheDocument();
    expect(screen.queryByTitle('Bob')).not.toBeInTheDocument();

    const loadsBefore = boardLoads(fetchMock);
    act(() => socket.reconnect());
    await waitFor(() =>
      expect(screen.queryByText(/Reconnecting/)).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(boardLoads(fetchMock)).toBeGreaterThan(loadsBefore));
    expect(socket.sentEvents('joinBoard')).toHaveLength(2);
  });

  it('ignores presence for other boards', async () => {
    const { socket } = setup();
    await screen.findByText('Card A');
    act(() => socket.serverEmit('presence', { boardId: 'other', users: [bobRef] }));
    expect(screen.queryByTitle('Bob')).not.toBeInTheDocument();
  });

  it('leaves the board when access is lost', async () => {
    const { socket, router } = setup();
    await screen.findByText('Card A');
    act(() => socket.serverEmit('accessChanged', { boardId: 'board-1', role: null }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/boards'));
    expect(
      screen.getByText('You no longer have access to this board'),
    ).toBeInTheDocument();
  });

  it('switches to read-only when the role is lowered', async () => {
    const { socket } = setup('editor');
    await screen.findByText('Card A');
    act(() =>
      socket.serverEmit('accessChanged', { boardId: 'other-board', role: 'viewer' }),
    );
    expect(screen.queryByText(/You are a viewer/)).not.toBeInTheDocument();
    act(() => socket.serverEmit('accessChanged', { boardId: 'board-1', role: 'viewer' }));
    expect(await screen.findByText(/You are a viewer/)).toBeInTheDocument();
    expect(screen.getByText('Your role on this board is now viewer')).toBeInTheDocument();
  });

  it('shows a new board name when someone renames it', async () => {
    const { socket, queryClient, fetchMock } = setup('viewer');
    await screen.findByText('Card A');
    await waitFor(() => expect(boardLoads(fetchMock)).toBe(2));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    act(() => socket.serverEmit('boardRenamed', { boardId: 'other', name: 'Nope' }));
    act(() =>
      socket.serverEmit('boardRenamed', { boardId: 'board-1', name: 'Sprint 2' }),
    );
    expect(await screen.findByRole('heading', { name: 'Sprint 2' })).toBeInTheDocument();
  });

  describe('board settings', () => {
    const sent = (fetchMock: ReturnType<typeof mockApi>, method: string) =>
      fetchMock.mock.calls.filter(([, init]) => init?.method === method);

    it.each(['editor', 'viewer'] as const)('are hidden from %ss', async (role) => {
      setup(role);
      await screen.findByRole('heading', { name: 'Sprint 1' });
      expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
    });

    it('let the owner rename the board', async () => {
      let name = 'Sprint 1';
      const { user } = setup('owner', {
        'GET /boards/board-1': () => ({ ...makeBoard(), name }),
        'PATCH /boards/board-1': (body: unknown) => {
          name = (body as { name: string }).name;
          return { ...makeBoard(), name };
        },
      });
      await user.click(await screen.findByRole('button', { name: 'Settings' }));
      const input = screen.getByLabelText('Board name');
      expect(input).toHaveValue('Sprint 1');
      await user.clear(input);
      await user.type(input, '  Sprint 2 ');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(
        await screen.findByRole('heading', { name: 'Sprint 2' }),
      ).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    });

    it('send nothing when the name is unchanged or the dialog is dismissed', async () => {
      const { user, fetchMock } = setup();
      await user.click(await screen.findByRole('button', { name: 'Settings' }));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Settings' }));
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(sent(fetchMock, 'PATCH')).toHaveLength(0);
    });

    it('show why a rename failed and stay open', async () => {
      const { user } = setup('owner', {
        'PATCH /boards/board-1': {
          status: 400,
          body: { code: 'VALIDATION_FAILED', message: 'name is too long' },
        },
      });
      await user.click(await screen.findByRole('button', { name: 'Settings' }));
      await user.type(screen.getByLabelText('Board name'), '!');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('name is too long');
    });

    it('delete the board after a confirmation, without an access-lost message', async () => {
      const socket = new FakeSocket();
      const { user, router, fetchMock } = setup(
        'owner',
        {
          'DELETE /boards/board-1': () => {
            // The server announces the delete before it answers the request.
            socket.serverEmit('accessChanged', { boardId: 'board-1', role: null });
            return { status: 204, body: null };
          },
        },
        socket,
      );
      await user.click(await screen.findByRole('button', { name: 'Settings' }));
      await user.click(screen.getByRole('button', { name: 'Delete board' }));
      expect(screen.getByRole('alert')).toHaveTextContent('the board and its 4 cards');
      expect(sent(fetchMock, 'DELETE')).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: 'Confirm delete' }));
      await waitFor(() => expect(router.state.location.pathname).toBe('/boards'));
      expect(sent(fetchMock, 'DELETE')).toHaveLength(1);
      expect(screen.getByText('“Sprint 1” was deleted')).toBeInTheDocument();
      expect(
        screen.queryByText('You no longer have access to this board'),
      ).not.toBeInTheDocument();
    });

    it('show why a delete failed, and still react to losing access later', async () => {
      const { user, socket, router } = setup('owner', {
        'DELETE /boards/board-1': {
          status: 500,
          body: { code: 'INTERNAL', message: 'Server down' },
        },
      });
      await user.click(await screen.findByRole('button', { name: 'Settings' }));
      await user.click(screen.getByRole('button', { name: 'Delete board' }));
      await user.click(screen.getByRole('button', { name: 'Confirm delete' }));
      expect(await screen.findByText('Server down')).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/boards/board-1');

      act(() => socket.serverEmit('accessChanged', { boardId: 'board-1', role: null }));
      await waitFor(() => expect(router.state.location.pathname).toBe('/boards'));
    });
  });

  it('leaves when joining is refused', async () => {
    mockApi({ 'GET /boards/board-1': makeBoard(), 'GET /boards': [] });
    const socket = new FakeSocket();
    socket.respond('joinBoard', () => ({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Board not found', correlationId: 'c' },
    }));
    const { router } = renderApp('/boards/board-1', { socket });
    await waitFor(() => expect(router.state.location.pathname).toBe('/boards'));
  });

  it('explains a board that does not exist', async () => {
    mockApi({
      'GET /boards/board-1': {
        status: 404,
        body: { code: 'NOT_FOUND', message: 'Board not found' },
      },
    });
    renderApp('/boards/board-1');
    expect(
      await screen.findByText(/does not exist, or you are not a member/),
    ).toBeInTheDocument();
  });

  describe('card dialog', () => {
    it('edits a card and sends only what changed', async () => {
      const { socket, user } = setup();
      socket.respond('updateCard', (p) => ({
        ok: true,
        data: {
          card: {
            ...card('a', 'col-todo', 0, 'Card A'),
            description: p.description ?? '',
          },
        },
      }));
      await user.click(await screen.findByRole('button', { name: 'Card A' }));
      const dialog = screen.getByRole('dialog');
      await user.type(within(dialog).getByLabelText('Description'), 'More details');
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));

      expect(socket.sentEvents('updateCard')).toEqual([
        { boardId: 'board-1', cardId: 'a', description: 'More details' },
      ]);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('saves with Ctrl+Enter and counts characters', async () => {
      const { socket, user } = setup();
      socket.respond('updateCard', () => ({
        ok: true,
        data: { card: { ...card('a', 'col-todo', 0, 'Card A'), description: 'Hi' } },
      }));
      await user.click(await screen.findByRole('button', { name: 'Card A' }));
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByText('6/200')).toBeInTheDocument();
      expect(within(dialog).getByText(/by Alice Smith/)).toBeInTheDocument();
      await user.type(within(dialog).getByLabelText('Description'), 'Hi');
      expect(within(dialog).getByText('2/2000')).toBeInTheDocument();
      await user.keyboard('{Control>}{Enter}{/Control}');

      expect(socket.sentEvents('updateCard')).toEqual([
        { boardId: 'board-1', cardId: 'a', description: 'Hi' },
      ]);
    });

    it('does not send anything when nothing changed, and closes on Escape', async () => {
      const { socket, user } = setup();
      await user.click(await screen.findByRole('button', { name: 'Card A' }));
      await user.click(screen.getByRole('button', { name: 'Save' }));
      expect(socket.sentEvents('updateCard')).toEqual([]);

      await user.click(screen.getByRole('button', { name: 'Card B' }));
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('deletes a card after confirming', async () => {
      const { socket, user } = setup();
      await user.click(await screen.findByRole('button', { name: 'Card B' }));
      await user.click(screen.getByRole('button', { name: 'Delete' }));
      await user.click(screen.getByRole('button', { name: 'Confirm delete' }));
      expect(socket.sentEvents('deleteCard')).toEqual([
        { boardId: 'board-1', cardId: 'b' },
      ]);
      await waitFor(() => expect(screen.queryByText('Card B')).not.toBeInTheDocument());
    });

    it('warns when someone else edits the open card, and can load their version', async () => {
      const { socket, user } = setup();
      await user.click(await screen.findByRole('button', { name: 'Card A' }));
      act(() =>
        socket.serverEmit('cardUpdated', {
          card: { ...card('a', 'col-todo', 0, 'Card A'), description: 'Bob was here' },
          by: bobRef,
        }),
      );
      expect(await screen.findByText(/Bob just updated this card/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Load their version' }));
      expect(screen.getByLabelText('Description')).toHaveValue('Bob was here');
      expect(screen.queryByText(/Bob just updated this card/)).not.toBeInTheDocument();
    });

    it('closes with a message when someone deletes the open card', async () => {
      const { socket, user } = setup();
      await user.click(await screen.findByRole('button', { name: 'Card A' }));
      act(() =>
        socket.serverEmit('cardDeleted', {
          cardId: 'a',
          columnId: 'col-todo',
          by: bobRef,
        }),
      );
      expect(await screen.findByText('Bob deleted this card')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('is read-only for viewers', async () => {
      const { user } = setup('viewer');
      await user.click(await screen.findByRole('button', { name: 'Card A' }));
      expect(screen.getByText('No description.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  describe('members panel', () => {
    it('lists members, and lets the owner add one', async () => {
      const { user, fetchMock } = setup('owner', {
        'POST /boards/board-1/members': (body: unknown) => {
          expect(body).toEqual({ email: 'carol@example.com', role: 'viewer' });
          return {
            user: { id: 'c', email: 'carol@example.com', name: 'Carol' },
            role: 'viewer',
          };
        },
      });
      await user.click(await screen.findByRole('button', { name: 'Members' }));
      const panel = screen.getByRole('complementary', { name: 'Members' });
      expect(await within(panel).findByText('Bob')).toBeInTheDocument();
      // The button counts members; the panel marks the current user.
      expect(screen.getByRole('button', { name: 'Members' })).toHaveTextContent(
        'Members2',
      );
      expect(within(panel).getByText('(you)')).toBeInTheDocument();

      await user.type(within(panel).getByLabelText(/Email/), 'carol@example.com');
      await user.selectOptions(within(panel).getByLabelText('Role'), 'viewer');
      await user.click(within(panel).getByRole('button', { name: 'Add member' }));
      await waitFor(() =>
        expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(
          true,
        ),
      );
      await user.click(within(panel).getByRole('button', { name: 'Close members' }));
      expect(
        screen.queryByRole('complementary', { name: 'Members' }),
      ).not.toBeInTheDocument();
    });

    it('closes the members panel with Escape', async () => {
      const { user } = setup('owner');
      await user.click(await screen.findByRole('button', { name: 'Members' }));
      expect(screen.getByRole('complementary', { name: 'Members' })).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(
        screen.queryByRole('complementary', { name: 'Members' }),
      ).not.toBeInTheDocument();
    });

    it('shows why adding failed, and hides the form from non-owners', async () => {
      const { user } = setup('owner', {
        'POST /boards/board-1/members': {
          status: 404,
          body: { code: 'NOT_FOUND', message: 'No account uses this email' },
        },
      });
      await user.click(await screen.findByRole('button', { name: 'Members' }));
      await user.type(screen.getByLabelText(/Email/), 'nobody@example.com');
      await user.click(screen.getByRole('button', { name: 'Add member' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'No account uses this email',
      );
    });

    it('lets the owner change a role and remove a member', async () => {
      const calls: string[] = [];
      const { user } = setup('owner', {
        'PATCH /boards/board-1/members/u-bob': (body: unknown) => {
          calls.push(`role:${(body as { role: string }).role}`);
          return { user: bob, role: 'viewer' };
        },
        'DELETE /boards/board-1/members/u-bob': () => {
          calls.push('remove');
          return { status: 204, body: null };
        },
      });
      await user.click(await screen.findByRole('button', { name: 'Members' }));
      // The owner has no controls on their own row.
      expect(await screen.findByLabelText('Role of Bob')).toBeInTheDocument();
      expect(screen.queryByLabelText('Role of Alice Smith')).not.toBeInTheDocument();

      await user.selectOptions(screen.getByLabelText('Role of Bob'), 'viewer');
      await user.click(screen.getByRole('button', { name: 'Remove Bob' }));
      await user.click(screen.getByRole('button', { name: 'Remove Bob?' }));
      await waitFor(() => expect(calls).toEqual(['role:viewer', 'remove']));
    });

    it('shows why a member change failed', async () => {
      const { user } = setup('owner', {
        'PATCH /boards/board-1/members/u-bob': {
          status: 400,
          body: { code: 'VALIDATION_FAILED', message: 'Not allowed' },
        },
      });
      await user.click(await screen.findByRole('button', { name: 'Members' }));
      await user.selectOptions(await screen.findByLabelText('Role of Bob'), 'viewer');
      expect(await screen.findByRole('alert')).toHaveTextContent('Not allowed');
    });

    it('has no add form for editors', async () => {
      const { user } = setup('editor');
      await user.click(await screen.findByRole('button', { name: 'Members' }));
      expect(await screen.findByText('Bob')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Add member' }),
      ).not.toBeInTheDocument();
    });
  });
});
