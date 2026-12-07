import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FacilityOverview } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const INST = '0190a000-0000-7000-8000-00000000f001';
const ITEM = '0190a000-0000-7000-8000-00000000f101';

const overview: FacilityOverview = {
  intervalDays: 180,
  summary: { institutions: 1, meanIndex: 62.5, items: 2, poor: 1, inspectionsDue: 1, openRequests: 3 },
  conditionMix: { good: 1, poor: 1 },
  trend: [
    { period: '2026-10', meanIndex: 70 },
    { period: '2026-11', meanIndex: 62.5 },
  ],
  institutions: [
    {
      id: INST,
      name: 'Lucknow Sports Hostel',
      nameHi: null,
      districtId: 'd1',
      districtName: 'Lucknow',
      index: 62.5,
      sports: [{ sportCode: 'ATH', index: 62.5, missing: ['JUMP_PIT'] }],
      items: [
        {
          id: ITEM,
          facilityTypeCode: 'TRACK_400',
          count: 1,
          condition: 'poor',
          lastInspectedOn: '2026-03-01',
          inspectionDue: true,
        },
      ],
      poor: 1,
      inspectionsDue: 1,
      openRequests: 3,
    },
  ],
};

const lookups = {
  sports: [],
  divisions: [],
  districts: [],
  blocks: [],
  facilityTypes: [
    { code: 'TRACK_400', name: '400 m track', nameHi: '400 मी ट्रैक', category: 'athletics' },
    { code: 'JUMP_PIT', name: 'Jump pit', nameHi: 'कूद गड्ढा', category: 'athletics' },
  ],
  reasonCodes: {},
  consentNotice: null,
  institutionTypes: [],
};

const routes = (caps: Record<string, string>, posted: unknown[] = []) => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: meFor('district_officer', caps) }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
  'GET /registry/lookups': () => ({ status: 200, body: lookups }),
  'GET /facilities/overview': () => ({ status: 200, body: overview }),
  [`GET /facilities/${ITEM}/inspections`]: () => ({
    status: 200,
    body: [
      {
        id: 'i1',
        inspectedOn: '2026-03-01',
        condition: 'poor',
        notes: 'Surface cracked',
        inspectorUserId: null,
      },
    ],
  }),
  [`POST /facilities/${ITEM}/inspections`]: (b: unknown) => {
    posted.push(b);
    return { status: 201, body: { id: 'i2', facilityId: ITEM, current: true } };
  },
});

describe('facilities (P17)', () => {
  it('shows the summary, items with due inspections and what is missing', async () => {
    const { client } = fakeApi(routes({ 'dashboards.view': 'district' }), { signedIn: true });
    renderApp(client, '/facilities');
    expect(await screen.findByText('An inspection is due 180 days after the last one.')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Institutions' });
    const row = within(table).getByRole('row', { name: /Lucknow Sports Hostel/ });
    expect(within(row).getByText('62.5')).toBeInTheDocument();
    await userEvent.click(within(row).getByRole('button', { name: /Show items/ }));
    const item = (await screen.findByText('400 m track')).closest('tr')!;
    expect(within(item).getByText('Due')).toBeInTheDocument();
    expect(within(item).getByText('01-03-2026')).toBeInTheDocument();
    expect(screen.getByText('Missing for its sports: Jump pit')).toBeInTheDocument();
    // Without facilities.manage the button only opens the history.
    await userEvent.click(screen.getByRole('button', { name: /History: 400 m track/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Surface cracked')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Save inspection' })).toBeNull();
  });

  it('records an inspection', async () => {
    const posted: unknown[] = [];
    const { client } = fakeApi(
      routes({ 'dashboards.view': 'district', 'facilities.manage': 'dist' }, posted),
      { signedIn: true },
    );
    renderApp(client, '/facilities');
    await userEvent.click(await screen.findByRole('button', { name: /Show items/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Record inspection: 400 m track/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText(/Condition/), 'fair');
    await userEvent.type(within(dialog).getByLabelText('Notes'), 'Patched');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save inspection' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ condition: 'fair', notes: 'Patched' });
    expect((posted[0] as { inspectedOn: string }).inspectedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
