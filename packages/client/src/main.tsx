import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { routes } from './App';
import { AuthProvider } from './auth/AuthContext';
import { NoticeProvider } from './notices/NoticeContext';
// Bundled with the app (no font CDN), so the demo looks the same offline.
import '@fontsource-variable/inter/index.css';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    // Live updates come over the socket, so there's no need to refetch on window focus.
    queries: { refetchOnWindowFocus: false, retry: 1 },
  },
});

const router = createBrowserRouter(routes);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <NoticeProvider>
          <RouterProvider router={router} />
        </NoticeProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
