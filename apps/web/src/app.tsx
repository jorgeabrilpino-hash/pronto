import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router/dom';
import { queryClient } from './api/queryClient';
import { MockBanner } from './components/MockBanner';
import { router } from './routes/router';

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MockBanner />
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}
