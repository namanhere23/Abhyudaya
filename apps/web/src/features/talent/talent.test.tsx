import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Candidate, Makeup, SelectionDetail, WatchlistEntry } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const ASHA = '0190a000-0000-7000-8000-0000000000e1';
const SEL = '0190a000-0000-7000-8000-0000000000f1';
const DIST = '0190a000-0000-7000-8000-0000000000d1';
const cid = (n: number) => `0190a000-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`;

const base = (role: Parameters<typeof meFor>[0], caps: Record<string, string>) => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: meFor(role, caps) }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
  'GET /registry/lookups': () => ({
    status: 200,
    body: {
      sports: [],
      divisions: [],
      districts: [{ id: DIST, name: 'Barabanki', nameHi: 'बाराबंकी', lgdCode: null, divisionId: 'x' }],
      blocks: [],
      facilityTypes: [],
      reasonCodes: {},
      consentNotice: null,
      institutionTypes: [],
      employmentTypes: [],
      facilityConditions: [],
    },
  }),
});

const entry = (over: Partial<WatchlistEntry> = {}): WatchlistEntry => ({
  athleteId: ASHA,
  humanId: 'UP-ATH-000017',
  nameEn: 'Asha Verma',
  nameHi: 'आशा वर्मा',
  sex: 'F',
  age: 13.4,
  sportName: 'Athletics',
  sportNameHi: 'एथलेटिक्स',
  institutionName: 'Barabanki Stadium',
  institutionNameHi: null,
  districtId: DIST,
  districtName: 'Barabanki',
  signal: 84.2,
  lower: 76.1,
  upper: 90.3,
  components: { performance: 88, progress: 79.5, competition: null },
  flags: ['high_signal'],
  relativeAgeQuarter: 4,
  maturityCategory: 'late',
  trainingAgeYears: 1.5,
  computedOn: '2026-12-07',
  nominations: 0,
  lastAction: null,
  lastActionAt: null,
  verified: 1,
  unverified: 2,
  ...over,
});

const makeupData: Makeup = {
  basis: 'top_signal',
  pool: 40,
  shortlist: 4,
  makeup: {
    sex: [
      { key: 'F', pool: 20, poolShare: 50, shortlist: 1, shortlistShare: 25, gap: -25 },
      { key: 'M', pool: 20, poolShare: 50, shortlist: 3, shortlistShare: 75, gap: 25 },
    ],
    district: [{ key: DIST, pool: 40, poolShare: 100, shortlist: 4, shortlistShare: 100, gap: 0 }],
    relativeAgeQuarter: [
      { key: 'Q1', pool: 10, poolShare: 25, shortlist: 3, shortlistShare: 75, gap: 50 },
      { key: 'Q4', pool: 10, poolShare: 25, shortlist: 0, shortlistShare: 0, gap: -25 },
    ],
    maturity: [{ key: 'unknown', pool: 40, poolShare: 100, shortlist: 4, shortlistShare: 100, gap: 0 }],
  },
};

const candidate = (n: number, over: Partial<Candidate> = {}): Candidate => ({
  id: cid(n),
  maskedCode: `C-0${n}`,
  athleteId: null,
  name: null,
  nameHi: null,
  humanId: null,
  source: 'criteria',
  snapshot: {
    age: 12 + n / 10,
    sex: n % 2 ? 'F' : 'M',
    districtId: DIST,
    districtName: 'Barabanki',
    signal: 90 - n,
    lower: 80 - n,
    upper: 95 - n,
    components: { performance: 90 - n, progress: 70, competition: null },
    flags: [],
    relativeAgeQuarter: (n % 4) + 1,
    maturityCategory: 'on_time',
    trainingAgeYears: 2,
    tests: { SPRINT_50M: 90 - n, BROAD_JUMP: 80 + n },
    bestCompetitionPercentile: n === 1 ? 92 : null,
    nominated: false,
  },
  trialScores: {},
  decision: null,
  decisionReason: null,
  decidedAt: null,
  notifiedAt: null,
  ...over,
});

const selection = (over: Partial<SelectionDetail> = {}): SelectionDetail => ({
  id: SEL,
  name: 'Sports hostel intake 2027',
  nameHi: null,
  sportId: 'sp',
  sportName: 'Athletics',
  sportNameHi: 'एथलेटिक्स',
  ageMin: 10,
  ageMax: 14,
  sex: null,
  intake: 4,
  status: 'reviewing',
  closesOn: null,
  criteria: {},
  canManage: false,
  masked: true,
  compareLimits: { min: 2, max: 6 },
  panelExpiresAt: '2026-12-28T00:00:00.000Z',
  panel: [],
  candidates: [1, 2, 3, 4, 5, 6, 7].map((n) => candidate(n)),
  ...over,
});

describe('talent watchlist', () => {
  it('shows each athlete with the signal range, flags and context, and the make-up against the pool', async () => {
    const api = fakeApi(
      {
        ...base('district_officer', { 'talent.nominate': 'dist', 'talent.review': 'dist' }),
        'GET /talent/watchlist': () => ({ status: 200, body: [entry()] }),
        'GET /talent/watchlist/makeup': () => ({ status: 200, body: makeupData }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/talent');
    const row = await screen.findByRole('row', { name: /Asha Verma/ });
    expect(within(row).getByText('High signal')).toBeInTheDocument();
    expect(within(row).getByRole('img', { name: '84.2 (range 76.1–90.3)' })).toBeInTheDocument();
    expect(within(row).getByText(/Born in quarter 4/)).toBeInTheDocument();
    expect(within(row).getByText('1 verified, 2 not yet')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('A screening aid, not a selection decision');
    const quarter = await screen.findByRole('table', { name: 'Birth quarter' });
    const q1 = within(quarter).getByRole('row', { name: /Born in quarter 1/ });
    expect(q1).toHaveTextContent('+50');
    expect(within(quarter).getByRole('row', { name: /Born in quarter 4/ })).toHaveTextContent('-25');
    const districtTable = screen.getByRole('table', { name: 'District' });
    expect(within(districtTable).getByText('Barabanki')).toBeInTheDocument();
  });

  it('lets a coach nominate with a reason from the evidence page', async () => {
    const api = fakeApi(
      {
        ...base('coach', { 'talent.nominate': 'own' }),
        [`GET /talent/athletes/${ASHA}`]: () => ({
          status: 200,
          body: {
            athlete: {
              id: ASHA,
              humanId: 'UP-ATH-000017',
              nameEn: 'Asha Verma',
              nameHi: null,
              sex: 'F',
              dob: '2013-08-01',
              age: 13.4,
              sportName: 'Athletics',
              sportNameHi: null,
              institutionName: null,
              districtName: null,
            },
            latest: null,
            history: [],
            weights: { performance: 0.6, progress: 0.25, competition: 0.15 },
            progressCycles: [],
            tests: [
              {
                testCode: 'SPRINT_50M',
                nameEn: '50 m sprint',
                nameHi: '50 मी दौड़',
                measuredOn: '2026-11-20',
                value: 7.1,
                unit: 's',
                percentile: 97,
                exceptional: true,
                verification: 'unverified',
                counted: false,
              },
            ],
            competitions: [],
            nominations: [],
            actions: [],
          },
        }),
        'POST /talent/nominations': () => ({
          status: 201,
          body: { id: cid(99), status: 'pending', dueAt: '2026-12-21T00:00:00.000Z' },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, `/talent/athletes/${ASHA}`);
    expect(await screen.findByText('Not counted: exceptional result not yet verified')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Nominate' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send nomination' }));
    expect(api.calls.some((c) => c.method === 'POST' && c.path === '/talent/nominations')).toBe(false);
    await userEvent.type(within(dialog).getByLabelText(/Why this athlete/), 'Fastest in the squad');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send nomination' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.path === '/talent/nominations')?.body).toEqual({
        athleteId: ASHA,
        reason: 'Fastest in the squad',
      }),
    );
  });
});

describe('selection review', () => {
  const routes = () => ({
    ...base('panel_member', { 'selection.panel': 'own' }),
    [`GET /selections/${SEL}`]: () => ({ status: 200, body: selection() }),
    [`GET /selections/${SEL}/makeup`]: () => ({ status: 200, body: makeupData }),
    [`GET /selections/${SEL}/compare`]: (_b: unknown, url: URL) => {
      const ids = url.searchParams.get('ids')!.split(',');
      return { status: 200, body: selection().candidates.filter((c) => ids.includes(c.id)) };
    },
  });

  it('compares 2 to 6 masked candidates side by side', async () => {
    const api = fakeApi(routes(), { signedIn: true });
    renderApp(api.client, `/talent/selections/${SEL}`);
    const compare = await screen.findByRole('button', { name: /Compare selected/ });
    expect(screen.queryByText('Asha Verma')).not.toBeInTheDocument();
    expect(screen.getByText('Names are hidden so the panel judges the evidence.')).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Show names' })).not.toBeInTheDocument();
    const boxes = screen.getAllByRole('checkbox');
    await userEvent.click(boxes[0]!);
    expect(compare).toBeDisabled();
    for (const b of boxes.slice(1, 7)) await userEvent.click(b);
    // The seventh tick is refused: at most six.
    expect(compare).toHaveTextContent('Compare selected (6)');
    expect(compare).toBeEnabled();
    await userEvent.click(compare);
    const table = await screen.findByRole('table', { name: 'Side-by-side comparison' });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers.filter(Boolean)).toEqual(['C-01', 'C-02', 'C-03', 'C-04', 'C-05', 'C-06']);
    expect(within(table).getByRole('row', { name: /SPRINT_50M/ })).toHaveTextContent('P89');
    expect(api.calls.find((c) => c.path === `/selections/${SEL}/compare`)).toBeTruthy();
  });

  it('shows the make-up before decisions and records a decision only with a reason', async () => {
    const api = fakeApi(
      {
        ...routes(),
        [`POST /selections/${SEL}/candidates/${cid(1)}/decision`]: () => ({
          status: 200,
          body: { id: cid(1), decision: 'waitlist', maskedCode: 'C-01' },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, `/talent/selections/${SEL}`);
    expect(
      await screen.findByText('Top 4 by signal compared with the pool (no decisions yet)'),
    ).toBeInTheDocument();
    const row = screen.getByRole('row', { name: /C-01/ });
    await userEvent.click(within(row).getByRole('button', { name: 'Decide' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('Decision'), 'waitlist');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save decision' }));
    expect(api.calls.some((c) => c.path.endsWith('/decision'))).toBe(false);
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Strong but one place short');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save decision' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.path.endsWith('/decision'))?.body).toEqual({
        decision: 'waitlist',
        reason: 'Strong but one place short',
      }),
    );
  });
});
