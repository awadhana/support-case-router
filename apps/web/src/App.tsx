import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout.js';
import { ToastProvider } from './components/Toast.js';
import { ApiError } from './lib/api.js';
import { AgentsPage } from './pages/AgentsPage.js';
import { AvailabilityPage } from './pages/AvailabilityPage.js';
import { CaseDetailPage } from './pages/CaseDetailPage.js';
import { CasesPage } from './pages/CasesPage.js';
import { ManagerPage } from './pages/ManagerPage.js';
import { NewCasePage } from './pages/NewCasePage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // One retry for a dropped connection. A 4xx answer will not change by asking again, and
      // when the API is down the error should show at once.
      retry: (count, error) =>
        count < 1 &&
        !(
          error instanceof ApiError &&
          ((error.status >= 400 && error.status < 500) ||
            (error.status >= 502 && error.status <= 504))
        ),
      refetchOnWindowFocus: false,
      staleTime: 10_000,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Navigate to="/cases" replace />} />
              <Route path="cases" element={<CasesPage />} />
              <Route path="cases/new" element={<NewCasePage />} />
              <Route path="cases/:id" element={<CaseDetailPage />} />
              <Route path="agents" element={<AgentsPage />} />
              <Route path="availability" element={<AvailabilityPage />} />
              <Route path="manager" element={<ManagerPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
