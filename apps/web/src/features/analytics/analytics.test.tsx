import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp, renderWithProviders } from '../../test/render';
import { PerformanceTab } from './PerformanceTab';

beforeAll(async () => {
  await import('./index');
}, 60_000);
beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const ASHA = '0190a000-0000-7000-8000-0000000000e1';
const metric = (code: string, nameEn: string, score: number | null, over: Record<string, unknown> = {}) => ({
  id: `0190a000-0000-7000-8000-00000000f${code.length}0`,
  code,
  nameEn,
  nameHi: `${nameEn} (हि)`,
  descriptionEn: 'd',
  descriptionHi: 'd',
  icon: 'zap',
  colorToken: 'chart-1',
  score,
  band: score === null ? null : { code: 'building', en: 'Building', hi: 'निर्माणाधीन' },
  coverage: score === null ? 0.4 : 1,
  asOf: '2026-11-21',
  provisional: false,
  trend: score === null ? null : { slopePerYear: -9.5, cycles: 3, direction: 'down', reliable: true },
  nextLevel: score === null ? null : { level: 'district', target: 60, points: 60 - score },
  ...over,
});
const ANALYTICS = {
  athleteId: ASHA,
  sportCode: 'ATHLETICS',
  status: {
    id: '0190a000-0000-7000-8000-0000000000a1',
    status: 'stalled',
    reasons: ['composite_low', 'previous_cycle_low'],
    ruleVersion: 'status-v1',
    cycleEnd: '2026-11-21',
    statusDate: '2026-12-01',
    compositeC: -1.43,
    compositeSe: 0.52,
    cByTest: { SPRINT_50M: { c: -1.5, rci: -2.4, z1: 0.6, z2: -0.6 } },
  },
  statusHistory: [
    { id: 'h1', cycleEnd: '2026-07-04', status: 'on_track', compositeC: 0.4 },
    { id: 'h2', cycleEnd: '2026-11-21', status: 'stalled', compositeC: -1.43 },
  ],
  metrics: [
    metric('strength_power', 'Strength / Power', 31),
    metric('speed', 'Speed', 44, { icon: 'gauge', provisional: true }),
    metric('endurance', 'Endurance', null, { icon: 'heart-pulse' }),
    metric('agility_mobility', 'Agility / Mobility', 72, {
      icon: 'move',
      nextLevel: { level: 'state', target: 75, points: 3 },
    }),
  ],
  tests: [
    {
      derivedId: 'd1',
      resultId: 'r1',
      testCode: 'SPRINT_50M',
      nameEn: '50 m sprint',
      nameHi: '50 मीटर दौड़',
      unit: 's',
      direction: 'lower',
      decimals: 2,
      isGrowth: false,
      value: 7.62,
      percentile: 38.2,
      z: -0.3,
      maturityAdjustedPercentile: 45,
      provisional: false,
      normVersion: 'synthetic-x',
      ageAtTest: 15.3,
      measuredOn: '2026-11-21',
      gap: {
        ageCategory: 'U16',
        basis: 'norms',
        levels: [{ level: 'district', order: 1, value: 7.31, source: 'p75' }],
        next: { level: 'district', target: 7.31, units: 0.31, percent: 4.2 },
        projection: null,
      },
    },
  ],
  focusAreas: [
    {
      code: 'LOWER_POWER_ACCEL',
      focusEn: 'Lower-body power and acceleration work',
      focusHi: 'x',
      rationale: 'r',
      triggeredBy: [
        { fact: 'metric.strength_power.score', op: '<', threshold: 40, actual: 31 },
        { fact: 'metric.speed.score', op: '<', threshold: 50, actual: 44 },
      ],
    },
  ],
  maturity: {
    measuredOn: '2026-11-21',
    offsetYears: 2.1,
    errorYears: 0.5,
    method: 'mirwald',
    category: 'on_time',
  },
  relativeAge: { quarter: 2, cutoff: '01-01' },
};
const DETAIL = {
  ...ANALYTICS.metrics[1],
  history: [
    { id: 'm1', asOf: '2026-07-04', score: 58, band: 'strong', coverage: 1 },
    { id: 'm2', asOf: '2026-11-21', score: 44, band: 'building', coverage: 1 },
  ],
  explanation: {
    formula: 'weighted_percentile',
    weights: { SPRINT_50M: 0.6, SPRINT_30M: 0.4 },
    minCoverage: 0.5,
    inputs: [
      {
        testCode: 'SPRINT_50M',
        nameEn: '50 m sprint',
        nameHi: 'x',
        unit: 's',
        resultId: 'r1',
        value: 7.62,
        percentile: 44,
        measuredOn: '2026-11-21',
        weight: 0.6,
        share: 1,
        provisional: false,
        normVersion: 'synthetic-x',
      },
    ],
    missing: [{ testCode: 'SPRINT_30M', nameEn: '30 m sprint', nameHi: 'x' }],
  },
  configVersion: 'ab12cd34',
  levels: [{ level: 'district', order: 1, score: 60, reached: false }],
};

function server(caps: Record<string, string>, extra: Parameters<typeof fakeApi>[0] = {}) {
  return fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({ status: 200, body: meFor('sports_scientist', caps) }),
      [`GET /athletes/${ASHA}/analytics`]: () => ({ status: 200, body: ANALYTICS }),
      [`GET /athletes/${ASHA}/metrics/speed`]: () => ({ status: 200, body: DETAIL }),
      ...extra,
    },
    { signedIn: true },
  );
}

describe('performance tab', () => {
  it('shows status with its reasons and rule version, the four metrics and test gaps', async () => {
    const api = server({ 'analytics.view': 'state' });
    renderWithProviders(<PerformanceTab athleteId={ASHA} />, { client: api.client });
    expect(await screen.findByText('Progress status')).toBeInTheDocument();
    expect(screen.getAllByText('Stalled').length).toBeGreaterThan(0);
    expect(screen.getByText('Progress was also below expected in the previous cycle.')).toBeInTheDocument();
    expect(screen.getByText(/Rule set status-v1/)).toBeInTheDocument();
    const cards = ['Strength / Power', 'Speed', 'Endurance', 'Agility / Mobility'].map((n) =>
      screen.getByRole('region', { name: n }),
    );
    expect(within(cards[0]!).getByText('31')).toBeInTheDocument();
    expect(within(cards[0]!).getByText('Falling')).toBeInTheDocument();
    expect(within(cards[1]!).getByText('Provisional')).toBeInTheDocument();
    expect(within(cards[2]!).getByText('Not enough tests yet')).toBeInTheDocument();
    expect(within(cards[3]!).getByText('3 points to State level')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: '50 m sprint' })).toHaveAttribute('aria-valuenow', '38');
    expect(
      screen.getByText(/0.31 s to District \(4.2%\) · Not reached on the current trend/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Maturity-adjusted percentile 45/)).toBeInTheDocument();
  });

  it('names what triggered each focus area, and shows maturity with its caution', async () => {
    const api = server({ 'analytics.view': 'state' });
    renderWithProviders(<PerformanceTab athleteId={ASHA} />, { client: api.client });
    expect(await screen.findByText('Lower-body power and acceleration work')).toBeInTheDocument();
    expect(
      screen.getByText(/Strength \/ Power: 31 \(rule < 40\); Speed: 44 \(rule < 50\)/),
    ).toBeInTheDocument();
    expect(screen.getByText('On-time maturer')).toBeInTheDocument();
    expect(screen.getByText(/±0.5 years of error/)).toBeInTheDocument();
    expect(screen.getByText('Birth quarter 2 counted from the 01-01 cut-off')).toBeInTheDocument();
  });

  it('explains a metric: every input with its weight, the missing test, and the versions', async () => {
    const user = userEvent.setup();
    const api = server({ 'analytics.view': 'state' });
    renderWithProviders(<PerformanceTab athleteId={ASHA} />, { client: api.client });
    const speed = await screen.findByRole('region', { name: 'Speed' });
    await user.click(within(speed).getByRole('button', { name: 'How is this calculated?' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Not measured yet: 30 m sprint')).toBeInTheDocument();
    expect(
      within(dialog).getByText('A score needs at least 50% of the weight measured.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/Norms synthetic-x · settings ab12cd34/)).toBeInTheDocument();
    expect(within(dialog).getByRole('cell', { name: '0.6' })).toBeInTheDocument();
  });

  it('explains the status per goal test on request', async () => {
    const user = userEvent.setup();
    const api = server({ 'analytics.view': 'state' });
    renderWithProviders(<PerformanceTab athleteId={ASHA} />, { client: api.client });
    const status = (await screen.findByText('Progress status')).closest('section')!;
    await user.click(within(status as HTMLElement).getByRole('button', { name: 'How is this calculated?' }));
    expect(screen.getByText('0.6 → -0.6')).toBeInTheDocument();
  });

  it('shows an empty state before the first analysis', async () => {
    const api = server(
      { 'analytics.view': 'state' },
      {
        [`GET /athletes/${ASHA}/analytics`]: () => ({
          status: 200,
          body: {
            ...ANALYTICS,
            status: null,
            statusHistory: [],
            metrics: ANALYTICS.metrics.map((m) => ({ ...m, score: null })),
          },
        }),
      },
    );
    renderWithProviders(<PerformanceTab athleteId={ASHA} />, { client: api.client });
    expect(await screen.findByText(/No analytics yet/)).toBeInTheDocument();
  });
});

describe('analytics runs page', () => {
  it('shows a background run finishing without a page refresh', async () => {
    let complete = false;
    const api = server(
      { 'analytics.run': 'state' },
      {
        'GET /admin/analytics/runs': () => ({
          status: 200,
          body: [
            {
              id: 'r1',
              kind: 'full',
              status: complete ? 'completed' : 'running',
              startedAt: '2026-12-01T20:30:00Z',
              finishedAt: complete ? '2026-12-01T20:31:00Z' : null,
              stats: {},
              error: null,
            },
          ],
        }),
      },
    );
    renderApp(api.client, '/admin/analytics');
    expect(await screen.findByRole('cell', { name: 'Running' })).toBeVisible();
    complete = true;
    expect(await screen.findByRole('cell', { name: 'Completed' }, { timeout: 6_000 })).toBeVisible();
  });

  it('lists runs and starts one', async () => {
    const user = userEvent.setup();
    const api = server(
      { 'analytics.run': 'state' },
      {
        'GET /admin/analytics/runs': () => ({
          status: 200,
          body: [
            {
              id: 'r1',
              kind: 'full',
              status: 'completed',
              startedAt: '2026-12-01T20:30:00Z',
              finishedAt: '2026-12-01T20:31:00Z',
              stats: { athletes: 1188 },
              error: null,
            },
          ],
        }),
        'POST /admin/analytics/run': () => ({ status: 202, body: { runId: 'r2' } }),
      },
    );
    renderApp(api.client, '/admin/analytics');
    expect(await screen.findByText('1188')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Refit norms and run' }));
    await waitFor(() =>
      expect(api.calls.some((c) => c.method === 'POST' && c.path === '/admin/analytics/run')).toBe(true),
    );
    expect(api.calls.find((c) => c.method === 'POST')!.body).toEqual({ refitNorms: true });
  });
});
