import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeBoard } from '../test/fixtures';
import { mockApi, renderApp } from '../test/render';

const summary = (id: string, name: string, role: 'owner' | 'editor' | 'viewer') => ({
  id,
  name,
  role,
  createdAt: '',
  updatedAt: '',
});

describe('BoardsPage', () => {
  it('lists the user’s boards with their role', async () => {
    mockApi({
      'GET /boards': [
        summary('b1', 'Sprint 1', 'owner'),
        summary('b2', 'Team', 'viewer'),
      ],
    });
    renderApp('/boards');
    const link = await screen.findByRole('link', { name: /Sprint 1/ });
    expect(link).toHaveAttribute('href', '/boards/b1');
    expect(screen.getByRole('link', { name: /Team/ })).toHaveTextContent('viewer');
  });

  it('updates when the user is added to a board, changes role or is removed', async () => {
    let boards: ReturnType<typeof summary>[] = [];
    mockApi({ 'GET /boards': () => boards });
    const { socket } = renderApp('/boards');
    await screen.findByText(/No boards yet/);

    boards = [summary('b1', 'Sprint 1', 'editor')];
    act(() => socket.serverEmit('accessChanged', { boardId: 'b1', role: 'editor' }));
    const link = await screen.findByRole('link', { name: /Sprint 1/ });
    expect(link).toHaveTextContent('editor');

    boards = [summary('b1', 'Sprint 1', 'viewer')];
    act(() => socket.serverEmit('accessChanged', { boardId: 'b1', role: 'viewer' }));
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /Sprint 1/ })).toHaveTextContent('viewer'),
    );

    boards = [];
    act(() => socket.serverEmit('accessChanged', { boardId: 'b1', role: null }));
    expect(await screen.findByText(/No boards yet/)).toBeInTheDocument();
  });

  it('updates when a board is renamed', async () => {
    let boards = [summary('b1', 'Sprint 1', 'viewer')];
    mockApi({ 'GET /boards': () => boards });
    const { socket } = renderApp('/boards');
    await screen.findByRole('link', { name: /Sprint 1/ });

    boards = [summary('b1', 'Sprint 2', 'viewer')];
    act(() => socket.serverEmit('boardRenamed', { boardId: 'b1', name: 'Sprint 2' }));
    expect(await screen.findByRole('link', { name: /Sprint 2/ })).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    mockApi({ 'GET /boards': [] });
    renderApp('/boards');
    expect(await screen.findByText(/No boards yet/)).toBeInTheDocument();
  });

  it('shows a loading error', async () => {
    mockApi({
      'GET /boards': { status: 500, body: { code: 'INTERNAL', message: 'Server down' } },
    });
    renderApp('/boards');
    expect(await screen.findByRole('alert')).toHaveTextContent('Server down');
  });

  it('creates a board and opens it', async () => {
    mockApi({
      'GET /boards': [],
      'POST /boards': (body: unknown) =>
        summary('board-1', (body as { name: string }).name, 'owner'),
      'GET /boards/board-1': makeBoard(),
    });
    const { user, router } = renderApp('/boards');
    await user.type(await screen.findByLabelText('New board name'), '  Sprint 1 ');
    await user.click(screen.getByRole('button', { name: 'Create board' }));
    expect(await screen.findByRole('heading', { name: 'Sprint 1' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/boards/board-1');
  });

  it('shows why creating a board failed', async () => {
    mockApi({
      'GET /boards': [],
      'POST /boards': {
        status: 400,
        body: { code: 'VALIDATION_FAILED', message: 'name is too long' },
      },
    });
    const { user } = renderApp('/boards');
    await user.type(await screen.findByLabelText('New board name'), 'x');
    await user.click(screen.getByRole('button', { name: 'Create board' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('name is too long');
  });
});
