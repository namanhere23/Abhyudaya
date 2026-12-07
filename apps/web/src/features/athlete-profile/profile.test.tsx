import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AthleteDashboard, Goal } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp, renderWithProviders } from '../../test/render';
import { GoalCard, Roadmap } from './GoalCard';
import { DashboardTab } from './DashboardTab';

beforeAll(async () => {
  await import('./index');
}, 60_000);
beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const ASHA = '0190a000-0000-7000-8000-0000000000e1';
const GOAL = '0190a000-0000-7000-8000-0000000000c1';
const metric = (code: string, nameEn: string, score: number | null) => ({
  id: score === null ? null : `0190a000-0000-7000-8000-00000000f0${code.length}`,
  code,
  nameEn,
  nameHi: nameEn,
  descriptionEn: 'd',
  descriptionHi: 'd',
  icon: 'zap',
  colorToken: 'chart-1',
  score,
  band: score === null ? null : { code: 'building', en: 'Building', hi: 'x' },
  coverage: 1,
  asOf: '2026-11-21',
  provisional: false,
  trend: score === null ? null : { slopePerYear: -9, cycles: 3, direction: 'down' as const, reliable: true },
  nextLevel: score === null ? null : { level: 'district', target: 60, points: 60 - score },
});
const analytics = {
  athleteId: ASHA,
  sportCode: 'ATHLETICS',
  status: {
    id: 's1',
    status: 'stalled' as const,
    reasons: ['composite_low'],
    ruleVersion: 'status-v1',
    cycleEnd: '2026-11-21',
    statusDate: '2026-12-01',
    compositeC: -1.4,
    compositeSe: 0.5,
    cByTest: {},
  },
  statusHistory: [],
  metrics: [
    metric('strength_power', 'Strength / Power', 31),
    metric('speed', 'Speed', 44),
    metric('endurance', 'Endurance', null),
    metric('agility_mobility', 'Agility / Mobility', 72),
  ],
  tests: [
    {
      derivedId: 'd1',
      resultId: 'r1',
      testCode: 'SPRINT_50M',
      nameEn: '50 m sprint',
      nameHi: '50 मीटर दौड़',
      unit: 's',
      direction: 'lower' as const,
      decimals: 2,
      isGrowth: false,
      value: 7.62,
      percentile: 38.2,
      z: -0.3,
      maturityAdjustedPercentile: null,
      provisional: false,
      normVersion: 'n',
      ageAtTest: 15.3,
      measuredOn: '2026-11-21',
      gap: null,
    },
  ],
  focusAreas: [],
  maturity: null,
  relativeAge: { quarter: 2, cutoff: '01-01' },
};
const DASHBOARD = {
  header: {
    id: ASHA,
    humanId: 'UPA-26-000123-4',
    nameEn: 'Asha Verma',
    nameHi: 'आशा वर्मा',
    sex: 'F',
    dateOfBirth: '2011-08-01',
    age: 15,
    photoUrl: null,
    paraClassification: null,
    consentStatus: 'full',
    sportName: 'Athletics',
    sportNameHi: 'एथलेटिक्स',
    institutionId: '0190a000-0000-7000-8000-0000000000a9',
    institutionName: 'Lucknow Sports Hostel',
    institutionNameHi: null,
    coach: {
      id: '0190a000-0000-7000-8000-0000000000a8',
      humanId: 'UPC-1',
      nameEn: 'Ravi Kumar',
      nameHi: null,
    },
    squad: { id: '0190a000-0000-7000-8000-0000000000a7', name: 'U16 Sprint' },
    qrPayload: 'qr',
  },
  status: { status: 'stalled', reason: 'composite_low', cycleEnd: '2026-11-21' },
  analytics,
  trajectory: {
    points: [
      { cycleEnd: '2026-03-01', c: 0.3, status: 'on_track' },
      { cycleEnd: '2026-07-04', c: -1.1, status: 'watch' },
      { cycleEnd: '2026-11-21', c: -1.4, status: 'stalled' },
    ],
    expected: { watchBelow: -0.5, stalledBelow: -1 },
  },
  training: {
    athleteId: ASHA,
    last4Weeks: { sessions: 20, attended: 18, byStatus: {}, rate: 0.9, streak: 0 },
    season: { from: '2026-04-01', sessions: 100, attended: 90, byStatus: {}, rate: 0.9, streak: 0 },
    flag: null,
    weeklyLoad: [
      { weekStart: '2026-11-02', load: 1800, sessions: 5 },
      { weekStart: '2026-11-09', load: 2100, sessions: 5 },
    ],
    injuryPeriods: [],
  },
  goals: { active: 1, proposed: 1, next: null },
  competitions: [],
  cases: { open: 0, items: [] },
  gamification: { recentAwards: [], personalRecords: 0 },
} as unknown as AthleteDashboard;

const goal = (over: Partial<Goal> = {}): Goal => ({
  id: GOAL,
  athleteId: ASHA,
  kind: 'test',
  titleEn: 'Run 50 m under 7.3 s',
  titleHi: null,
  testCode: 'SPRINT_50M',
  metricCode: null,
  baselineValue: 7.9,
  targetValue: 7.3,
  unit: 's',
  direction: 'lower',
  startOn: '2026-06-01',
  targetDate: '2027-06-01',
  status: 'active',
  achievedOn: null,
  proposedByAthlete: false,
  notes: null,
  version: 3,
  progress: { current: 7.62, percent: 46.7, expectedPercent: 50, achieved: false, onSchedule: true },
  milestones: [
    {
      id: 'm1',
      titleEn: 'Reach district level',
      titleHi: null,
      targetValue: 7.6,
      dueOn: '2026-11-01',
      reached: true,
    },
    {
      id: 'm2',
      titleEn: 'Run 50 m under 7.3 s',
      titleHi: null,
      targetValue: 7.3,
      dueOn: '2027-06-01',
      reached: false,
    },
  ],
  ...over,
});

function server(caps: Record<string, string>, extra: Parameters<typeof fakeApi>[0] = {}, role = 'coach') {
  return fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({ status: 200, body: meFor(role as 'coach', caps) }),
      [`GET /athletes/${ASHA}/dashboard`]: () => ({ status: 200, body: DASHBOARD }),
      [`GET /athletes/${ASHA}/analytics`]: () => ({ status: 200, body: analytics }),
      ...extra,
    },
    { signedIn: true },
  );
}

describe('athlete dashboard', () => {
  it("tells Asha's story: header, stalled status with reason, four metric cards, trajectory and training", async () => {
    const api = server({ 'athletes.view': 'own', 'analytics.view': 'own' });
    renderWithProviders(<DashboardTab athleteId={ASHA} />, { client: api.client });
    expect(await screen.findByText('Asha Verma')).toBeInTheDocument();
    expect(screen.getByText(/Coach Ravi Kumar/)).toBeInTheDocument();
    expect(
      screen.getByText('Progress across the goal tests is well below what was expected.'),
    ).toBeInTheDocument();
    for (const n of ['Strength / Power', 'Speed', 'Endurance', 'Agility / Mobility'])
      expect(screen.getByRole('region', { name: n })).toBeInTheDocument();
    // insufficient-data state on a metric card
    expect(
      within(screen.getByRole('region', { name: 'Endurance' })).getByText('Not enough tests yet'),
    ).toBeInTheDocument();
    // the trajectory title states the finding, and the table view carries the thresholds
    expect(screen.getByText('Progress has stayed below expected for the last cycles')).toBeInTheDocument();
    expect(screen.getByText('90%')).toBeInTheDocument();
    expect(screen.getByText('No competition results yet.')).toBeInTheDocument();
    expect(screen.getByText(/Badges and personal records appear here/)).toBeInTheDocument();
  });

  it('shows the trajectory as a table with the status bands', async () => {
    const user = userEvent.setup();
    const api = server({ 'athletes.view': 'own', 'analytics.view': 'own' });
    renderWithProviders(<DashboardTab athleteId={ASHA} />, { client: api.client });
    await screen.findByText('Asha Verma');
    const chart = screen
      .getByText('Progress has stayed below expected for the last cycles')
      .closest('section')!;
    await user.click(within(chart as HTMLElement).getByRole('button', { name: 'View as table' }));
    const table = within(chart as HTMLElement).getByRole('table');
    expect(within(table).getByText('Stalled')).toBeInTheDocument();
    expect(within(table).getByText('-1.4')).toBeInTheDocument();
  });

  it('opens on the dashboard tab of the profile, with goals and history tabs by capability', async () => {
    const api = server(
      { 'athletes.view': 'own', 'analytics.view': 'own', 'goals.view': 'own' },
      {
        [`GET /athletes/${ASHA}`]: () => ({
          status: 200,
          body: {
            ...DASHBOARD.header,
            phone: null,
            email: null,
            homeDistrictId: null,
            homeDistrictName: null,
            school: null,
            schoolClass: null,
            externalIds: {},
            status: 'active',
            mergedIntoId: null,
            consentPurposes: [],
            sportId: null,
            version: 1,
            createdAt: '2026-01-01T00:00:00Z',
            guardians: [],
            enrolments: [],
            consents: [],
          },
        }),
      },
    );
    renderApp(api.client, `/athletes/${ASHA}`);
    expect(await screen.findByRole('tab', { name: 'Dashboard', selected: true })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Goals and roadmap' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'History' })).not.toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Speed' })).toBeInTheDocument();
  });
});

describe('goals', () => {
  it('a goal card shows progress against elapsed time and milestones', () => {
    renderWithProviders(<GoalCard goal={goal()} actor="viewer" onAction={() => {}} />);
    expect(screen.getByRole('progressbar', { name: '47% of the way' })).toHaveAttribute(
      'aria-valuenow',
      '47',
    );
    expect(screen.getByText(/50% of the time has passed/)).toBeInTheDocument();
    expect(screen.getByText('On schedule')).toBeInTheDocument();
    expect(screen.getByText(/Target 7.3 s by 01-06-2027/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('a coach accepts a proposal; the athlete can only withdraw it', async () => {
    const user = userEvent.setup();
    const seen: unknown[] = [];
    const proposed = goal({ status: 'proposed', proposedByAthlete: true });
    const { unmount } = renderWithProviders(
      <GoalCard goal={proposed} actor="coach" onAction={(p) => seen.push(p)} />,
    );
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    expect(seen).toEqual([{ version: 3, status: 'active' }]);
    unmount();
    renderWithProviders(<GoalCard goal={proposed} actor="athlete" onAction={(p) => seen.push(p)} />);
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(seen.at(-1)).toEqual({ version: 3, status: 'cancelled' });
  });

  it('the roadmap lists milestones in date order with reached and overdue marks', () => {
    renderWithProviders(
      <Roadmap
        items={[
          {
            goalId: GOAL,
            goalTitleEn: 'Faster',
            goalTitleHi: null,
            milestoneId: 'm1',
            titleEn: 'Reach district level',
            titleHi: null,
            targetValue: 7.6,
            unit: 's',
            dueOn: '2026-11-01',
            reached: true,
            overdue: false,
          },
          {
            goalId: GOAL,
            goalTitleEn: 'Faster',
            goalTitleHi: null,
            milestoneId: 'm3',
            titleEn: 'Reach state level',
            titleHi: null,
            targetValue: 7.45,
            unit: 's',
            dueOn: '2026-11-20',
            reached: false,
            overdue: true,
          },
          {
            goalId: GOAL,
            goalTitleEn: 'Faster',
            goalTitleHi: null,
            milestoneId: 'm2',
            titleEn: 'Run 50 m under 7.3 s',
            titleHi: null,
            targetValue: 7.3,
            unit: 's',
            dueOn: '2027-06-01',
            reached: false,
            overdue: false,
          },
        ]}
      />,
    );
    const items = within(screen.getByRole('list', { name: 'Development roadmap' })).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Reached'),
      expect.stringContaining('Overdue'),
      expect.stringContaining('Due 01-06-2027'),
    ]);
  });

  it('a coach adds a goal with milestones suggested from the benchmark ladder', async () => {
    const user = userEvent.setup();
    const api = server(
      { 'goals.view': 'own', 'goals.manage': 'own', 'analytics.view': 'own' },
      {
        [`GET /athletes/${ASHA}/goals`]: () => ({ status: 200, body: { goals: [], timeline: [] } }),
        [`POST /athletes/${ASHA}/goals/preview`]: () => ({
          status: 200,
          body: {
            baselineValue: 7.62,
            unit: 's',
            direction: 'lower',
            ladder: [],
            milestones: [
              {
                level: 'state',
                titleEn: 'Reach state level',
                titleHi: null,
                targetValue: 7.45,
                dueOn: '2027-02-01',
              },
              {
                level: 'target',
                titleEn: 'Run 50 m under 7.3 s',
                titleHi: null,
                targetValue: 7.3,
                dueOn: '2027-06-01',
              },
            ],
          },
        }),
        [`POST /athletes/${ASHA}/goals`]: () => ({ status: 201, body: goal() }),
      },
    );
    const { GoalsTab } = await import('./GoalsTab');
    renderWithProviders(<GoalsTab athleteId={ASHA} />, { client: api.client });
    await user.click(await screen.findByRole('button', { name: 'Add goal' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Save goal' }));
    expect(within(dialog).getAllByText('Fill in this field.').length).toBeGreaterThan(0);
    await user.selectOptions(within(dialog).getByLabelText(/^Test/), 'SPRINT_50M');
    expect(within(dialog).getByText('Current: 7.62 s')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Goal/), 'Run 50 m under 7.3 s');
    await user.type(within(dialog).getByLabelText(/^Target value/), '7.3');
    await user.type(within(dialog).getByLabelText(/^Target date/), '2027-06-01');
    await user.click(within(dialog).getByRole('button', { name: 'Suggest milestones' }));
    expect(await within(dialog).findByText('Reach state level')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save goal' }));
    await waitFor(() =>
      expect(api.calls.some((c) => c.method === 'POST' && c.path === `/athletes/${ASHA}/goals`)).toBe(true),
    );
    expect(
      api.calls.find((c) => c.method === 'POST' && c.path === `/athletes/${ASHA}/goals`)!.body,
    ).toMatchObject({
      kind: 'test',
      testCode: 'SPRINT_50M',
      targetValue: 7.3,
      targetDate: '2027-06-01',
    });
  });
});
