import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { ApiError, type ApiClient } from '@khel/api-client';
import { i18n } from '../lib/i18n';
import { SessionProvider } from '../lib/session';
import { ToastProvider } from '../components/ui/Toast';

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        // Never retry a refusal (4xx); retry network/5xx twice.
        retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
      },
      // A write always runs, even when the browser says it is offline: it then fails with a NetworkError
      // that the form turns into a queued save (training sessions) or a "not saved" message. The default
      // ("online") would pause it silently and leave the button spinning in the field.
      mutations: { networkMode: 'always' },
    },
  });
}

export function AppProviders({
  children,
  client,
  queryClient,
}: {
  children: ReactNode;
  client?: ApiClient;
  queryClient?: QueryClient;
}) {
  const [qc] = useState(() => queryClient ?? makeQueryClient());
  return (
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <SessionProvider client={client}>{children}</SessionProvider>
        </ToastProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
