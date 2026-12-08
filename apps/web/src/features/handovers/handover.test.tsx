import { beforeEach, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderWithProviders } from '../../test/render';
import HandoverTab from './HandoverTab';

beforeEach(async () => {
  await i18n.changeLanguage('en');
});
it('shows a shared handover, asks about the selected packet, and links the answer to the exact source', async () => {
  const user = userEvent.setup(),
    athlete = 'athlete',
    id = 'packet',
    base = '/athletes/' + athlete + '/handovers';
  const { client, calls } = fakeApi(
    {
      'GET /me': () => ({ status: 200, body: meFor('coach', { 'handover.manage': 'own' }) }),
      ['GET ' + base]: () => ({
        status: 200,
        body: {
          external: true,
          records: [],
          packets: [
            {
              id,
              author: 'Outgoing coach',
              mine: false,
              read: false,
              readers: 0,
              version: 2,
              updatedAt: '2026-12-09',
              publishedAt: '2026-12-09',
              notes: { worked: 'Two claps helped.', tried: '', checkNext: 'Repeat the start.' },
            },
          ],
        },
      }),
      ['POST ' + base + '/' + id + '/ask']: () => ({
        status: 200,
        body: {
          mode: 'local',
          open: false,
          followUp: null,
          matches: [
            { id: id + '/checkNext', kind: 'checkNext', date: '2026-12-09', text: 'Repeat the start.' },
          ],
        },
      }),
    },
    { signedIn: true },
  );
  renderWithProviders(<HandoverTab athleteId={athlete} />, { client });
  expect(await screen.findByRole('link', { name: 'Ask about this handover' })).toHaveAttribute(
    'href',
    '#ask-handover',
  );
  expect(screen.getByRole('checkbox', { name: /Use AI/ })).not.toBeChecked();
  await user.click(
    await screen.findByRole('button', { name: 'What should I check before the next session?' }),
  );
  expect(await screen.findByRole('link', { name: /Show source/ })).toHaveAttribute(
    'href',
    '#source-packet/checkNext',
  );
  expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ useAi: false });
});
