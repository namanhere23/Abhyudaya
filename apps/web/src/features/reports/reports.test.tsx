import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);

const created = vi.fn(() => 'blob:report');
beforeEach(async () => {
  await i18n.changeLanguage('en');
  // jsdom has no object URLs; the download helper needs one.
  URL.createObjectURL = created;
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  created.mockClear();
});

const INST = '0190a000-0000-7000-8000-00000000b001';
const JOB = '0190a000-0000-7000-8000-00000000b101';
const EXP = '0190a000-0000-7000-8000-00000000b201';

const headMe = (caps: Record<string, string>) => {
  const m = meFor('institution_head', caps);
  const position = { ...m.position, scopeLevel: 'institution' as const, scopeId: INST };
  return { ...m, position, positions: [position] };
};

const base = (me: unknown) => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: me }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
  'GET /registry/lookups': () => ({
    status: 200,
    body: {
      sports: [],
      divisions: [],
      districts: [],
      blocks: [],
      facilityTypes: [],
      reasonCodes: {},
      consentNotice: null,
      institutionTypes: [],
    },
  }),
  'GET /institutions': () => ({
    status: 200,
    body: {
      items: [
        {
          id: INST,
          humanId: 'INS-0001',
          name: 'Lucknow Sports Hostel',
          nameHi: null,
          type: 'sports_hostel',
          districtId: 'd1',
        },
      ],
      total: 1,
      nextCursor: null,
    },
  }),
  'GET /reports': () => ({ status: 200, body: [] }),
  'GET /report-schedules': () => ({ status: 200, body: [] }),
});

describe('report centre (P17)', () => {
  it('opens a shareable tab and falls back when that tab is unavailable to the role', async () => {
    const { client } = fakeApi({ ...base(headMe({ 'reports.generate': 'inst' })) }, { signedIn: true });
    const { router } = renderApp(client, '/reports?tab=reports&period=2026-11');
    expect(await screen.findByRole('tab', { name: 'My reports' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('tab', { name: 'Schedules' }));
    expect(router.state.location.search).toContain('tab=schedules');
    expect(router.state.location.search).toContain('period=2026-11');
    await router.navigate('/reports?tab=approvals');
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'New report' })).toHaveAttribute('aria-selected', 'true'),
    );
    expect(screen.queryByRole('tab', { name: 'Approvals' })).toBeNull();
  });

  it("generates the institution's monthly report and downloads the PDF", async () => {
    const posted: unknown[] = [];
    const { client, calls } = fakeApi(
      {
        ...base(headMe({ 'reports.generate': 'inst' })),
        'POST /reports': (b) => {
          posted.push(b);
          return {
            status: 201,
            body: { id: JOB, status: 'ready', period: '2026-11', fileName: 'institution-2026-11.pdf' },
          };
        },
        [`GET /reports/${JOB}/file`]: () => ({ status: 200, body: 'pdf' }),
      },
      { signedIn: true },
    );
    renderApp(client, '/reports');
    expect(await screen.findByRole('tab', { name: 'New report' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Approvals' })).toBeNull();
    // The head's own institution is chosen for them.
    const subject = await screen.findByLabelText(/^Institution/);
    await waitFor(() => expect(subject).toHaveValue(INST));
    expect(
      within(subject).getByRole('option', { name: 'Lucknow Sports Hostel (INS-0001)' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Generate report' }));
    await waitFor(() =>
      expect(posted).toEqual([{ kind: 'institution_monthly', subjectId: INST, lang: 'en' }]),
    );
    await waitFor(() => expect(calls.some((c) => c.path === `/reports/${JOB}/file`)).toBe(true));
    expect(created).toHaveBeenCalled();
  });

  it('schedules a report to email addresses', async () => {
    const posted: unknown[] = [];
    const { client } = fakeApi(
      {
        ...base(headMe({ 'reports.generate': 'inst' })),
        'POST /report-schedules': (b) => {
          posted.push(b);
          return { status: 201, body: { id: 's1' } };
        },
      },
      { signedIn: true },
    );
    renderApp(client, '/reports');
    await userEvent.click(await screen.findByRole('tab', { name: 'Schedules' }));
    await waitFor(() => expect(screen.getByLabelText(/^Institution/)).toHaveValue(INST));
    await userEvent.type(screen.getByLabelText(/Email addresses/), 'head@example.org, dso@example.org');
    await userEvent.click(screen.getByRole('button', { name: 'Save schedule' }));
    await waitFor(() =>
      expect(posted).toEqual([
        {
          kind: 'institution_monthly',
          subjectId: INST,
          lang: 'en',
          recipients: ['head@example.org', 'dso@example.org'],
        },
      ]),
    );
  });

  it('lets the Directorate approve a pending export with a note', async () => {
    const decided: unknown[] = [];
    const { client } = fakeApi(
      {
        ...base(meFor('directorate', { 'exports.approve': 'state', 'data.export': 'state' })),
        'GET /exports': () => ({ status: 200, body: [] }),
        'GET /exports/pending': () => ({
          status: 200,
          body: decided.length
            ? []
            : [
                {
                  id: EXP,
                  dataset: 'athletes',
                  format: 'xlsx',
                  filters: {},
                  rowCount: 4200,
                  reason: 'Annual census',
                  createdAt: '2026-12-06T05:00:00Z',
                  userName: 'Ravi Kumar',
                  positionTitle: 'District sports officer, Kanpur Nagar',
                },
              ],
        }),
        [`POST /exports/${EXP}/decision`]: (b) => {
          decided.push(b);
          return {
            status: 200,
            body: {
              id: EXP,
              dataset: 'athletes',
              format: 'xlsx',
              filters: {},
              rowCount: 4200,
              status: 'approved',
              reason: 'Annual census',
              decisionNote: 'OK',
              decidedAt: '2026-12-07T05:00:00Z',
              createdAt: '2026-12-06T05:00:00Z',
            },
          };
        },
      },
      { signedIn: true },
    );
    renderApp(client, '/reports');
    expect(screen.queryByRole('tab', { name: 'New report' })).toBeNull();
    await userEvent.click(await screen.findByRole('tab', { name: 'Approvals' }));
    const card = await screen.findByRole('region', { name: /Athletes: Ravi Kumar/ });
    expect(within(card).getByText('Annual census')).toBeInTheDocument();
    expect(within(card).getByText(/4,200/)).toBeInTheDocument();
    await userEvent.type(within(card).getByLabelText('Note'), 'OK');
    await userEvent.click(within(card).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decided).toEqual([{ decision: 'approve', note: 'OK' }]));
    expect(await screen.findByText('Nothing waiting for approval.')).toBeInTheDocument();
  });
});
