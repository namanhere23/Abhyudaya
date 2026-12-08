import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProfileCorrection } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);
beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const pending = (id: string, field: string, oldValue: string, newValue: string): ProfileCorrection => ({
  id,
  athleteId: '0190a000-0000-7000-8000-00000000f0a1',
  athleteHumanId: 'UPA-2026-000123-7',
  athleteName: 'Asha Verma',
  athleteNameHi: null,
  field,
  oldValue,
  newValue,
  status: 'pending',
  decisionReason: null,
  decidedAt: null,
  createdAt: '2026-12-08T05:00:00Z',
});

function setup(conflict = false) {
  const decisions: { id: string; body: unknown }[] = [];
  let items = [
    pending('0190a000-0000-7000-8000-00000000c001', 'date_of_birth', '2012-05-04', '2012-04-05'),
    pending('0190a000-0000-7000-8000-00000000c002', 'school', 'GIC Kanpur', 'GIC Lucknow'),
  ];
  const decide = (id: string) => (b: unknown) => {
    decisions.push({ id, body: b });
    if (conflict)
      return {
        status: 409,
        body: { type: '/problems/conflict', title: 'Conflict', status: 409, code: 'stale_correction' },
      };
    items = items.filter((c) => c.id !== id);
    return {
      status: 200,
      body: { id, status: (b as { approve: boolean }).approve ? 'approved' : 'rejected' },
    };
  };
  const api = fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({ status: 200, body: meFor('institution_head', { 'corrections.decide': 'inst' }) }),
      'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
      'GET /corrections': () => ({ status: 200, body: items }),
      'POST /corrections/0190a000-0000-7000-8000-00000000c001/decision': decide(
        '0190a000-0000-7000-8000-00000000c001',
      ),
      'POST /corrections/0190a000-0000-7000-8000-00000000c002/decision': decide(
        '0190a000-0000-7000-8000-00000000c002',
      ),
    },
    { signedIn: true },
  );
  return { ...api, decisions };
}

describe('profile corrections queue (FR-REG-10, P21-T07)', () => {
  it('shows what changes and approves it', async () => {
    const user = userEvent.setup();
    const { client, decisions } = setup();
    renderApp(client, '/registry/corrections');
    const row = (await screen.findByText('Date of birth:', { exact: false })).closest('li')!;
    expect(within(row).getByText('04-05-2012')).toBeInTheDocument();
    expect(within(row).getByText('05-04-2012')).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(decisions).toEqual([{ id: '0190a000-0000-7000-8000-00000000c001', body: { approve: true } }]),
    );
    await waitFor(() =>
      expect(screen.queryByText('Date of birth:', { exact: false })).not.toBeInTheDocument(),
    );
  });

  it('needs a reason to reject', async () => {
    const user = userEvent.setup();
    const { client, decisions } = setup();
    renderApp(client, '/registry/corrections');
    const row = (await screen.findByText('School:', { exact: false })).closest('li')!;
    await user.click(within(row).getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Reject' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Records at the school say Kanpur');
    await user.click(confirm);
    await waitFor(() =>
      expect(decisions).toEqual([
        {
          id: '0190a000-0000-7000-8000-00000000c002',
          body: { approve: false, reason: 'Records at the school say Kanpur' },
        },
      ]),
    );
  });

  it('explains a correction that went stale', async () => {
    const user = userEvent.setup();
    const { client } = setup(true);
    renderApp(client, '/registry/corrections');
    const row = (await screen.findByText('School:', { exact: false })).closest('li')!;
    await user.click(within(row).getByRole('button', { name: 'Approve' }));
    expect(
      await screen.findByText(
        'The profile changed after this was asked. Reject it so the family can ask again.',
      ),
    ).toBeInTheDocument();
  });
});
