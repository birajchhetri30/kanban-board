import { Navigate, Outlet, type RouteObject } from 'react-router';
import { useAuth } from './auth/AuthContext';
import { AppLayout } from './components/AppLayout';
import { BoardPage } from './pages/BoardPage';
import { BoardsPage } from './pages/BoardsPage';
import { LoginPage, RegisterPage } from './pages/AuthPages';

/** Pages for logged-out users only (logged-in users go to their boards). */
function PublicOnly() {
  const { token } = useAuth();
  return token ? <Navigate to="/boards" replace /> : <Outlet />;
}

export const routes: RouteObject[] = [
  {
    element: <PublicOnly />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  {
    // AppLayout sends logged-out users to /login and opens the socket for everyone else.
    element: <AppLayout />,
    children: [
      { path: '/boards', element: <BoardsPage /> },
      { path: '/boards/:boardId', element: <BoardPage /> },
    ],
  },
  { path: '*', element: <Navigate to="/boards" replace /> },
];
