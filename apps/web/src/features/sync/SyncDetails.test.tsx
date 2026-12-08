import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SyncDetails } from './SyncDetails';
import { offlineQueue, queueOwner } from '../../lib/offline-queue';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderWithProviders } from '../../test/render';
import { i18n } from '../../lib/i18n';
import en from '@khel/i18n/locales/en.json';
let counter = 0;
afterEach(() => vi.restoreAllMocks());
beforeEach(async () => {
  await i18n.changeLanguage('en');
});

describe('device changes workbench', () => {
  it('shows a storage failure without claiming all changes were sent', async () => {
    vi.spyOn(offlineQueue, 'pending').mockRejectedValue(new Error('blocked storage'));
    renderWithProviders(
      <SyncDetails
        open
        onOpenChange={vi.fn()}
        owner="blocked"
        onFlush={vi.fn()}
        syncing={false}
        paused={false}
        online
      />,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(en.webRecovery.storageError);
    expect(screen.queryByText(en.webRecovery.allSent)).not.toBeInTheDocument();
  });
  it('shows only owned records and confirms discard without deleting another owner’s work', async () => {
    const owner = `owner-${++counter}`;
    await offlineQueue.enqueue(
      { method: 'PUT', path: '/training/sessions/test', body: {}, label: 'Own session' },
      owner,
    );
    const other = await offlineQueue.enqueue(
      { method: 'PUT', path: '/training/sessions/other', body: {}, label: 'Private other session' },
      `${owner}-other`,
    );
    renderWithProviders(
      <SyncDetails
        open
        onOpenChange={vi.fn()}
        owner={owner}
        onFlush={vi.fn()}
        syncing={false}
        paused={false}
        online
      />,
    );
    expect(await screen.findByText('Own session')).toBeInTheDocument();
    expect(screen.queryByText('Private other session')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Discard local copy' }));
    expect(await offlineQueue.pending(owner)).toHaveLength(1);
    const confirmation = screen.getByRole('dialog', { name: 'Discard this local copy?' });
    await userEvent.click(within(confirmation).getByRole('button', { name: 'Discard local copy' }));
    await waitFor(() => expect(screen.queryByText('Own session')).not.toBeInTheDocument());
    expect(await offlineQueue.pending(`${owner}-other`)).toHaveLength(1);
    await offlineQueue.discard(other.id!, `${owner}-other`);
  });
  it('offers correction rather than blind retry for a conflict and hides server details', async () => {
    const me = meFor('coach', {});
    me.user.id = `user-${++counter}`;
    const owner = queueOwner(me);
    const api = fakeApi({
      'GET /me': () => ({ status: 200, body: me }),
      'PUT /training/sessions/existing': () => ({
        status: 409,
        body: { title: 'Conflict', type: '/conflict', status: 409, detail: 'private medical detail' },
      }),
    });
    await offlineQueue.enqueue(
      { method: 'PUT', path: '/training/sessions/existing', body: { version: 2 }, label: 'Conflict session' },
      owner,
    );
    await offlineQueue.flush(api.client, owner, 'fixed');
    renderWithProviders(
      <SyncDetails
        open
        onOpenChange={vi.fn()}
        owner={owner}
        onFlush={vi.fn()}
        syncing={false}
        paused={false}
        online
      />,
    );
    expect(await screen.findByRole('link', { name: 'Reopen form' })).toHaveAttribute(
      'href',
      '/training/sessions/existing',
    );
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.queryByText('private medical detail')).not.toBeInTheDocument();
    const item = (await offlineQueue.failed(owner))[0]!;
    await offlineQueue.discardFailed(item.id!, owner);
  });
});
