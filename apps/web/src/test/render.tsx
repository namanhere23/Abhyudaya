import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router';
import type { ApiClient } from '@khel/api-client';
import { AppProviders, makeQueryClient } from '../app/App';
import { routeObjects } from '../app/router';

/** Renders a component inside every provider the app uses. */
export function renderWithProviders(
  ui: ReactElement,
  { client, path = '/' }: { client?: ApiClient; path?: string } = {},
) {
  return render(
    <AppProviders client={client} queryClient={makeQueryClient()}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </AppProviders>,
  );
}

/** Renders the whole app (real route table) at a path. */
export function renderApp(client: ApiClient, path = '/') {
  const router = createMemoryRouter(routeObjects, { initialEntries: [path] });
  const utils = render(
    <AppProviders client={client} queryClient={makeQueryClient()}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...utils, router };
}
