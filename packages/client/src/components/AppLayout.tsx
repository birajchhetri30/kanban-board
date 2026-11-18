import { Link, Navigate, Outlet } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { SocketProvider } from '../socket/SocketContext';

/** The frame around logged-in pages: header, and one socket for the whole session. */
export function AppLayout() {
  const { token, user, logout } = useAuth();
  if (!token || !user) return <Navigate to="/login" replace />;

  return (
    <SocketProvider key={token} token={token}>
      <header className="app-header">
        <Link to="/boards" className="brand">
          <span className="brand-mark" aria-hidden="true" />
          Kanban
        </Link>
        <div className="app-header-user">
          <span>{user.name}</span>
          <button type="button" className="button-ghost" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
    </SocketProvider>
  );
}
