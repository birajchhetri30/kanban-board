import { act, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AUTH_STORAGE_KEY, loadAuth, UNAUTHORIZED_EVENT } from '../auth/storage';
import { alice, aliceAuth, bob } from '../test/fixtures';
import { mockApi, renderApp } from '../test/render';

describe('Auth pages', () => {
  it('sends logged-out visitors to the login page', async () => {
    mockApi({});
    const { router } = renderApp('/boards', { auth: null });
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('logs in, remembers the user and shows their boards', async () => {
    mockApi({
      'POST /auth/login': { accessToken: 'new-token', user: alice },
      'GET /boards': [],
    });
    const { user, router } = renderApp('/login', { auth: null });

    await user.type(screen.getByLabelText('Email'), alice.email);
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(
      await screen.findByRole('heading', { name: 'Your boards' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/boards');
    expect(loadAuth()).toEqual({ token: 'new-token', user: alice });
    expect(screen.getByText('Alice Smith')).toBeInTheDocument();
  });

  it('shows the server’s error and stays on the page', async () => {
    mockApi({
      'POST /auth/login': {
        status: 401,
        body: { code: 'UNAUTHENTICATED', message: 'Invalid email or password' },
      },
    });
    const { user } = renderApp('/login', { auth: null });
    await user.type(screen.getByLabelText('Email'), 'x@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-one');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password',
    );
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });

  it('registers a new account', async () => {
    mockApi({
      'POST /auth/register': (body: unknown) => {
        expect(body).toEqual({
          email: 'bob@example.com',
          name: 'Bob',
          password: 'password123',
        });
        return { accessToken: 'bob-token', user: bob };
      },
      'GET /boards': [],
    });
    const { user } = renderApp('/register', { auth: null });
    await user.type(screen.getByLabelText('Name'), 'Bob');
    await user.type(screen.getByLabelText('Email'), 'bob@example.com');
    await user.type(screen.getByLabelText(/Password/), 'password123');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Bob')).toBeInTheDocument();
  });

  it('sends logged-in users away from the login page', async () => {
    mockApi({ 'GET /boards': [] });
    const { router } = renderApp('/login');
    await waitFor(() => expect(router.state.location.pathname).toBe('/boards'));
  });

  it('logs out from the header, and when the server rejects the token', async () => {
    mockApi({ 'GET /boards': [] });
    const { user } = renderApp('/boards');
    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(loadAuth()).toBeNull();
  });

  it('logs out when told the token is invalid (e.g. expired)', async () => {
    mockApi({ 'GET /boards': [] });
    renderApp('/boards');
    await screen.findByRole('heading', { name: 'Your boards' });
    act(() => {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    });
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('follows a login in another tab', async () => {
    mockApi({ 'GET /boards': [] });
    renderApp('/boards');
    await screen.findByText('Alice Smith');
    act(() => {
      localStorage.setItem(
        AUTH_STORAGE_KEY,
        JSON.stringify({ ...aliceAuth, token: 'bob-token', user: bob }),
      );
      window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY }));
    });
    expect(await screen.findByText('Bob')).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' }));
    });
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });
});
