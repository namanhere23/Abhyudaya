import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DashboardSummary } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const DIV = '0190a000-0000-7000-8000-00000000d001';
const LKO = '0190a000-0000-7000-8000-00000000d101';
const KNP = '0190a000-0000-7000-8000-00000000d102';
const VNS = '0190a000-0000-7000-8000-00000000d103';

const kpi = (
  code: string,
  nameEn: string,
  value: number | null,
  previous: number | null,
  unit = 'percent',
) => ({
  code,
  nameEn,
  nameHi: nameEn,
  definitionEn: `Definition of ${nameEn.toLowerCase()}.`,
  definitionHi: 'परिभाषा',
  unit,
  better: 'higher' as const,
  value,
  previous,
  change: value !== null && previous !== null ? value - previous : null,
  trend:
    value === null || previous === null ? null : value > previous ? ('better' as const) : ('worse' as const),
});

const child = (id: string, name: string, withStatus: number, stalled: number) => ({
  id,
  name,
  nameHi: null,
  athletes: withStatus + 5,
  tested: withStatus,
  withStatus,
  stalled,
  onTrack: withStatus - stalled,
  testCoverage: 0.8,
  attendanceRate: 0.75,
  openCases: 2,
  dqScore: 88,
  facilityIndex: 71,
  status: null,
});

const summary = (over: Partial<DashboardSummary> = {}): DashboardSummary => ({
  node: { level: 'division', id: DIV, name: 'Lucknow Division', nameHi: 'लखनऊ मंडल' },
  path: [
    { level: 'state', id: null, name: 'Uttar Pradesh', nameHi: 'उत्तर प्रदेश' },
    { level: 'division', id: DIV, name: 'Lucknow Division', nameHi: 'लखनऊ मंडल' },
  ],
  childLevel: 'district',
  period: { kind: 'month', key: '2026-11', from: '2026-11-01', to: '2026-11-30' },
  previousPeriod: { kind: 'month', key: '2026-10', from: '2026-10-01', to: '2026-10-31' },
  dataAsOf: '2026-12-01T00:30:00Z',
  generatedAt: '2026-12-07T05:00:00Z',
  kpis: [
    kpi('test_coverage', 'Test coverage', 0.82, 0.7),
    kpi('athletes_active', 'Active athletes', 140, 132, 'count'),
  ],
  statusMix: { on_track: 80, stalled: 20 },
  children: [child(LKO, 'Lucknow', 60, 6), child(KNP, 'Kanpur Nagar', 40, 14), child(VNS, 'Varanasi', 30, 3)],
  funnelLevels: [0.95, 0.998],
  trends: [
    { period: '2026-10', testCoverage: 0.7, stalledRate: 0.2, attendanceRate: 0.7, caseOnTime: 0.8 },
    { period: '2026-11', testCoverage: 0.82, stalledRate: 0.18, attendanceRate: 0.74, caseOnTime: 0.9 },
  ],
  pipeline: { signals: 12, watchlist: 6, invited: 4, nominated: 2, selected: 1 },
  relativeAge: { q1: 40, q2: 35, q3: 30, q4: 25 },
  deadlines: { closed: 10, onTime: 8, open: 3, overdue: 1 },
  metrics: [],
  map: {
    districts: [
      {
        id: LKO,
        name: 'Lucknow',
        nameHi: null,
        lat: 26.85,
        lng: 80.95,
        athletes: 65,
        testCoverage: 0.9,
        stalledRate: 0.1,
      },
      {
        id: KNP,
        name: 'Kanpur Nagar',
        nameHi: null,
        lat: 26.45,
        lng: 80.33,
        athletes: 45,
        testCoverage: 0.6,
        stalledRate: 0.35,
      },
      {
        id: VNS,
        name: 'Varanasi',
        nameHi: null,
        lat: 25.32,
        lng: 82.97,
        athletes: 35,
        testCoverage: null,
        stalledRate: null,
      },
    ],
    breaks: { testCoverage: [0.7], stalledRate: [0.2] },
  },
  institution: null,
  ...over,
});

const routes = (s: DashboardSummary, caps: Record<string, string> = { 'dashboards.view': 'division' }) => {
  const seen: URL[] = [];
  return {
    seen,
    routes: {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({ status: 200, body: meFor('division_officer', caps) }),
      'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
      'GET /saved-views': () => ({ status: 200, body: [] }),
      'GET /dashboards/summary': (_b: unknown, url: URL) => {
        seen.push(url);
        return { status: 200, body: s };
      },
    },
  };
};

describe('dashboard (P17)', () => {
  it('shows KPI tiles against the previous period, with the definition in a popover', async () => {
    const r = routes(summary());
    const { client } = fakeApi(r.routes, { signedIn: true });
    renderApp(client, '/dashboard');
    const tile = (await screen.findByText('Test coverage')).closest('li')!;
    expect(within(tile).getByText('82%')).toBeInTheDocument();
    expect(within(tile).getByText('Previous period: 70%')).toBeInTheDocument();
    expect(within(tile).getByText('+12 pt')).toBeInTheDocument();
    expect(within(tile).getByText('Better than the previous period.', { exact: false })).toBeInTheDocument();
    await userEvent.click(within(tile).getByRole('button', { name: 'How was this calculated?' }));
    expect(await screen.findByText('Definition of test coverage.')).toBeInTheDocument();
  });

  it('drills down through breadcrumbs and the children table, keeping the period in the URL', async () => {
    const r = routes(summary());
    const { client } = fakeApi(r.routes, { signedIn: true });
    const { router } = renderApp(client, `/dashboard?level=division&id=${DIV}&period=2026-11`);
    const crumbs = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Uttar Pradesh' })).toHaveAttribute(
      'href',
      '/dashboard?level=state&period=2026-11',
    );
    expect(within(crumbs).getByText('Lucknow Division')).toHaveAttribute('aria-current', 'page');
    expect(r.seen[0]!.searchParams.get('id')).toBe(DIV);
    expect(r.seen[0]!.searchParams.get('period')).toBe('2026-11');
    const table = screen.getByRole('table', { name: 'Districts' });
    await userEvent.click(within(table).getByRole('link', { name: 'Kanpur Nagar' }));
    await waitFor(() =>
      expect(router.state.location.search).toBe(`?level=district&id=${KNP}&period=2026-11`),
    );
    await waitFor(() => expect(r.seen.some((u) => u.searchParams.get('id') === KNP)).toBe(true));
  });

  it('changes the period from the selector', async () => {
    const r = routes(summary());
    const { client } = fakeApi(r.routes, { signedIn: true });
    const { router } = renderApp(client, `/dashboard?level=division&id=${DIV}`);
    const select = await screen.findByLabelText('Period');
    expect(select).toHaveValue('2026-11');
    await userEvent.selectOptions(select, '2026-Q3');
    await waitFor(() =>
      expect(router.state.location.search).toBe(`?level=division&id=${DIV}&period=2026-Q3`),
    );
  });

  it('offers the funnel plot as a table with each unit placed against the limits', async () => {
    const r = routes(summary());
    const { client } = fakeApi(r.routes, { signedIn: true });
    renderApp(client, '/dashboard');
    const heading = await screen.findByRole('heading', { name: 'Stalled or declining athletes by district' });
    const card = heading.closest('section')!;
    await userEvent.click(within(card).getByRole('button', { name: 'View as table' }));
    const table = within(card).getByRole('table');
    expect(within(table).getByRole('columnheader', { name: 'Position' })).toBeInTheDocument();
    const kanpur = within(table).getByRole('row', { name: /Kanpur Nagar/ });
    expect(within(kanpur).getByText('35')).toBeInTheDocument();
    expect(within(table).getAllByText(/the limits/).length).toBe(3);
  });

  it('switches the district map to a table and shows the legend classes', async () => {
    const r = routes(summary());
    const { client } = fakeApi(r.routes, { signedIn: true });
    renderApp(client, '/dashboard');
    const heading = await screen.findByRole('heading', { name: 'Districts by test coverage' });
    const card = heading.closest('section')!;
    expect(within(card).getByRole('img', { name: 'Districts by test coverage' })).toBeInTheDocument();
    expect(within(card).getByText('0%–70%')).toBeInTheDocument();
    expect(within(card).getByText('70%–100%')).toBeInTheDocument();
    expect(within(card).getByText('No data')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'Show as table' }));
    const table = within(card).getByRole('table');
    const varanasi = within(table).getByRole('row', { name: /Varanasi/ });
    expect(within(varanasi).getByText('—')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Lucknow' })).toHaveAttribute(
      'href',
      `/dashboard?level=district&id=${LKO}&period=2026-11`,
    );
    await userEvent.selectOptions(within(card).getByLabelText('Measure'), 'stalledRate');
    expect(
      within(card).getByRole('heading', { name: 'Districts by stalled or declining' }),
    ).toBeInTheDocument();
  });

  it('saves the current view', async () => {
    const r = routes(summary());
    const posted: unknown[] = [];
    const { client } = fakeApi(
      {
        ...r.routes,
        'POST /saved-views': (b) => {
          posted.push(b);
          return {
            status: 201,
            body: { id: 'v1', createdAt: '2026-12-07T05:00:00Z', filters: {}, ...(b as object) },
          };
        },
      },
      { signedIn: true },
    );
    renderApp(client, `/dashboard?level=division&id=${DIV}&period=2026-11`);
    await userEvent.click(await screen.findByRole('button', { name: 'Save view' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Open this view first' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save view' }));
    await waitFor(() =>
      expect(posted[0]).toEqual({
        name: 'Lucknow Division · November 2026',
        path: `/dashboard?level=division&id=${DIV}&period=2026-11`,
        isDefault: true,
      }),
    );
  });

  it("puts the role's dashboard on the home page", async () => {
    const r = routes(summary());
    const { client } = fakeApi(r.routes, { signedIn: true });
    renderApp(client, '/');
    expect(await screen.findByText('Test coverage')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Districts' })).toBeInTheDocument();
    // The compact home view leaves the map and trends to the full page.
    expect(screen.queryByRole('heading', { name: 'Districts by test coverage' })).toBeNull();
  });
});
