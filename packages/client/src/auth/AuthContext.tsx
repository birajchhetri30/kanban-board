import type { User } from '@kanban/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api } from '../api/endpoints';
import {
  AUTH_STORAGE_KEY,
  clearAuth,
  loadAuth,
  saveAuth,
  type StoredAuth,
  UNAUTHORIZED_EVENT,
} from './storage';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, name: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // Read once on start-up, so a reload keeps the user logged in.
  const [auth, setAuth] = useState<StoredAuth | null>(loadAuth);

  const remember = useCallback((next: StoredAuth) => {
    saveAuth(next);
    setAuth(next);
  }, []);

  const logout = useCallback(() => {
    clearAuth();
    setAuth(null);
    queryClient.clear(); // don't show the previous user's data to the next one
  }, [queryClient]);

  // The API client and the socket fire this when the server rejects the token.
  useEffect(() => {
    window.addEventListener(UNAUTHORIZED_EVENT, logout);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, logout);
  }, [logout]);

  // Logging in or out in another tab changes who this tab is too, so the page, the socket
  // and API calls never mix two accounts.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== AUTH_STORAGE_KEY) return;
      queryClient.clear();
      setAuth(loadAuth());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: auth?.user ?? null,
      token: auth?.token ?? null,
      login: async (email, password) => {
        const res = await api.login({ email, password });
        remember({ token: res.accessToken, user: res.user });
      },
      register: async (email, name, password) => {
        const res = await api.register({ email, name, password });
        remember({ token: res.accessToken, user: res.user });
      },
      logout,
    }),
    [auth, logout, remember],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
