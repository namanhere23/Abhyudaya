import { beforeEach, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

it('restores safe audit filters from a link and writes submitted changes back to the URL', async () => {
  const seen: URL[] = [];
  const api = fakeApi(
    {
      'GET /me': () => ({ status: 200, body: meFor('mis_admin', { 'audit.view': 'state' }) }),
      'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
      'GET /admin/audit': (_body, url) => {
        seen.push(url);
        return { status: 200, body: [] };
      },
    },
    { signedIn: true },
  );
  const { router } = renderApp(
    api.client,
    '/admin/audit?action=athlete.create&from=2026-02-30&objectType=athlete',
  );
  const action = await screen.findByLabelText('Action starts with');
  expect(action).toHaveValue('athlete.create');
  await waitFor(() => expect(seen.length).toBeGreaterThan(0));
  expect(seen[0]?.searchParams.get('from')).toBeNull();
  expect(seen[0]?.searchParams.get('action')).toBe('athlete.create');
  await userEvent.clear(action);
  await userEvent.type(action, 'athlete.update');
  await userEvent.click(screen.getByRole('button', { name: 'Search' }));
  expect(router.state.location.search).toContain('action=athlete.update');
  expect(router.state.location.search).toContain('objectType=athlete');
});
