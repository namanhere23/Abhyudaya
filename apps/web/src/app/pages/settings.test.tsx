import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

function server(opts: { conflict?: boolean; offline?: boolean } = {}) {
  const entry = {
    key: 'alerts.max_snooze_days',
    value: 30,
    category: 'alerts',
    description: 'Longest allowed snooze',
    version: 1,
    updatedAt: '2026-12-06T10:00:00Z',
  };
  const history: {
    id: string;
    key: string;
    oldValue: unknown;
    newValue: unknown;
    reason: string;
    changedBy: null;
    createdAt: string;
  }[] = [];
  const api = fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({ status: 200, body: meFor('mis_admin', { 'config.manage': 'state' }) }),
      'GET /admin/config': () => ({ status: 200, body: [entry] }),
      'GET /admin/config/alerts.max_snooze_days/history': () => ({ status: 200, body: history }),
      'PUT /admin/config/alerts.max_snooze_days': (body) => {
        if (opts.offline) throw new TypeError('Failed to fetch');
        if (opts.conflict)
          return { status: 409, body: { type: '/problems/conflict', title: 'Conflict', status: 409 } };
        const b = body as { value: number; reason: string };
        history.push({
          id: `0190a000-0000-7000-8000-00000000000${history.length}`,
          key: entry.key,
          oldValue: entry.value,
          newValue: b.value,
          reason: b.reason,
          changedBy: null,
          createdAt: new Date(Date.now() + history.length).toISOString(),
        });
        entry.value = b.value;
        entry.version++;
        return { status: 200, body: entry };
      },
    },
    { signedIn: true },
  );
  return api;
}

async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByText('alerts.max_snooze_days'));
  return screen.findByRole('dialog');
}

describe('Settings editor', () => {
  it('saves with a reason and the expected version, then shows the change in the history', async () => {
    const user = userEvent.setup();
    const api = server();
    renderApp(api.client, '/admin/settings');
    let dialog = await openEditor(user);
    expect(within(dialog).getByRole('button', { name: 'Save change' })).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('Value'));
    await user.type(within(dialog).getByLabelText('Value'), '21');
    await user.type(
      within(dialog).getByLabelText(/Reason for the change/),
      'Coaches asked for shorter snoozes',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save change' }));
    expect(await screen.findByText('Saved alerts.max_snooze_days (version 2)')).toBeInTheDocument();
    expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
      value: 21,
      reason: 'Coaches asked for shorter snoozes',
      expectedVersion: 1,
    });

    dialog = await openEditor(user);
    await waitFor(() =>
      expect(within(dialog).getByText(/Coaches asked for shorter snoozes/)).toBeInTheDocument(),
    );
  });

  it('explains a version conflict, and says nothing was saved when the server is unreachable', async () => {
    const user = userEvent.setup();
    renderApp(server({ conflict: true }).client, '/admin/settings');
    const dialog = await openEditor(user);
    await user.type(within(dialog).getByLabelText(/Reason for the change/), 'Testing a conflict');
    await user.click(within(dialog).getByRole('button', { name: 'Save change' }));
    expect(
      await within(dialog).findByText(/Someone changed this setting while you were editing/),
    ).toBeInTheDocument();
  });

  it('does not promise to send later when a non-queued save fails offline', async () => {
    const user = userEvent.setup();
    renderApp(server({ offline: true }).client, '/admin/settings');
    const dialog = await openEditor(user);
    await user.type(within(dialog).getByLabelText(/Reason for the change/), 'Testing offline');
    await user.click(within(dialog).getByRole('button', { name: 'Save change' }));
    expect(await within(dialog).findByText(/nothing was saved/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/will be sent later/)).toBeNull();
  });
});
