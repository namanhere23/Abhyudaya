import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BadgeView, Board, GamInsights, GamProfile } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const ATH = '0190a000-0000-7000-8000-0000000000a9';
const COACH = '0190a000-0000-7000-8000-0000000000c1';
const SPORT = '0190a000-0000-7000-8000-0000000000a1';
const CAPS = { 'gamification.view': 'self' };

const athleteMe = () => {
  const m = meFor('athlete', CAPS);
  const position = { ...m.position, scopeLevel: 'self' as const, scopeId: ATH };
  return { ...m, position, positions: [position] };
};

const badge = (over: Partial<BadgeView>): BadgeView => ({
  code: 'FIRST_STEPS',
  category: 'milestone',
  tier: 'bronze',
  icon: 'footprints',
  nameEn: 'First Steps',
  nameHi: 'पहला कदम',
  descriptionEn: 'Completed your first assessment.',
  descriptionHi: 'अपना पहला मूल्यांकन पूरा किया।',
  xp: 50,
  repeatable: 'once',
  milestone: true,
  earned: true,
  times: 1,
  lastAwardedAt: '2026-11-02T04:00:00.000Z',
  unseen: true,
  progress: null,
  ...over,
});

const profile: GamProfile = {
  subjectType: 'athlete',
  subjectId: ATH,
  xp: { total: 1240, season: 610, seasonStart: '2026-04-01' },
  level: {
    level: 5,
    nameEn: 'Competitor',
    nameHi: 'प्रतिस्पर्धी',
    xp: 1240,
    minXp: 1000,
    nextMinXp: 1500,
    nextNameEn: 'Contender',
    nextNameHi: 'दावेदार',
    progress: 0.48,
  },
  badges: [
    badge({}),
    badge({
      code: 'TEST_VETERAN',
      nameEn: 'Test Veteran',
      descriptionEn: 'Completed ten assessments.',
      earned: false,
      times: 0,
      lastAwardedAt: null,
      unseen: false,
      progress: { current: 7, target: 10 },
    }),
  ],
  streaks: [
    { kind: 'attendance', current: 6, best: 14, lastEventOn: '2026-11-30' },
    { kind: 'improvement', current: 2, best: 3, lastEventOn: '2026-09-30' },
  ],
  recentXp: [{ source: 'personal_record', xp: 40, earnedOn: '2026-11-20' }],
  personalRecords: [
    {
      testCode: 'SPRINT_50M',
      nameEn: '50 m sprint',
      nameHi: '50 मी. दौड़',
      unit: 's',
      decimals: 2,
      direction: 'lower',
      value: 7.41,
      previousValue: 7.62,
      setOn: '2026-11-20',
      isCurrent: true,
    },
  ],
};

const xpBoard = (over: Partial<Board> = {}): Board => ({
  definition: {
    code: 'ATH_XP',
    nameEn: 'XP this season',
    nameHi: 'इस सत्र के XP',
    descriptionEn: '',
    descriptionHi: '',
    measure: 'xp',
    measureCode: null,
    minParticipants: 5,
    verifiedOnly: false,
  },
  scope: { level: 'district', id: SPORT },
  period: { kind: 'season', from: '2026-04-01', to: '2026-12-07' },
  category: { sportId: SPORT, ageCategory: 'U16', sex: 'F' },
  unit: 'XP',
  direction: 'higher',
  decimals: 0,
  participants: 7,
  hidden: false,
  entries: [
    {
      rank: 1,
      tied: true,
      subjectId: null,
      name: 'Priya S.',
      isSelf: false,
      value: 900,
      context: { relativeAgeQuarter: 1, maturityCategory: null },
    },
    {
      rank: 1,
      tied: true,
      subjectId: null,
      name: 'Neha K.',
      isSelf: false,
      value: 900,
      context: { relativeAgeQuarter: 4, maturityCategory: 'late' },
    },
    {
      rank: 3,
      tied: false,
      subjectId: ATH,
      name: 'Asha Verma',
      isSelf: true,
      value: 610,
      context: { relativeAgeQuarter: 2, maturityCategory: null },
    },
  ],
  self: null,
  distribution: null,
  ...over,
});

const defs = {
  ageCategories: ['U12', 'U14', 'U16', 'OPEN'],
  boards: [
    {
      code: 'ATH_XP',
      subjectType: 'athlete',
      nameEn: 'XP this season',
      nameHi: 'इस सत्र के XP',
      descriptionEn: '',
      descriptionHi: '',
      measure: 'xp',
      measureCode: null,
      scopeLevels: ['institution', 'district'],
      period: 'season',
      minParticipants: 5,
      verifiedOnly: false,
    },
    {
      code: 'COACH_XP',
      subjectType: 'coach',
      nameEn: 'Coach practice XP',
      nameHi: 'प्रशिक्षक अभ्यास XP',
      descriptionEn: '',
      descriptionHi: '',
      measure: 'xp',
      measureCode: null,
      scopeLevels: ['district'],
      period: 'season',
      minParticipants: 5,
      verifiedOnly: false,
    },
  ],
};

const insights: GamInsights = {
  athleteId: ATH,
  ageCategory: 'U16',
  sex: 'F',
  seasonStart: '2026-04-01',
  tests: [
    {
      testCode: 'SPRINT_50M',
      nameEn: '50 m sprint',
      nameHi: '50 मी. दौड़',
      unit: 's',
      decimals: 2,
      direction: 'lower',
      best: { value: 7.41, on: '2026-11-20' },
      records: [
        {
          scopeLevel: 'institution',
          value: 7.41,
          holderName: null,
          held: true,
          setOn: '2026-11-20',
          source: 'platform',
          gap: 0,
          reached: true,
        },
        {
          scopeLevel: 'district',
          value: 7.12,
          holderName: 'Priya S.',
          held: false,
          setOn: '2026-08-02',
          source: 'platform',
          gap: 0.29,
          reached: false,
        },
      ],
      category: { participants: 12, percentile: 81.8, best: 7.12, gap: 0.29, reached: false },
    },
  ],
};

const common = (me: unknown) => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: me }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
  'GET /leaderboards': () => ({ status: 200, body: defs }),
  'GET /registry/lookups': () => ({
    status: 200,
    body: {
      sports: [{ id: SPORT, name: 'Athletics', nameHi: 'एथलेटिक्स', code: 'ATH', category: 'individual' }],
      divisions: [],
      districts: [],
      blocks: [],
      facilityTypes: [],
      reasonCodes: {},
      consentNotice: null,
      institutionTypes: [],
      employmentTypes: [],
      facilityConditions: [],
      consentPurposes: [],
      consentMethods: [],
    },
  }),
});

describe('athlete achievements (P16-T06)', () => {
  const routes = () => ({
    ...common(athleteMe()),
    'GET /gamification/me': () => ({ status: 200, body: { subjectType: 'athlete', subjectId: ATH } }),
    [`GET /gamification/athlete/${ATH}`]: () => ({ status: 200, body: profile }),
    [`POST /gamification/athlete/${ATH}/seen`]: () => ({ status: 200, body: { seen: 1 } }),
    'GET /leaderboards/ATH_XP': () => ({ status: 200, body: xpBoard() }),
    [`GET /gamification/athletes/${ATH}/insights`]: () => ({ status: 200, body: insights }),
  });

  it('shows the level, XP, streaks, records and a badge cabinet with locked progress', async () => {
    const { client, calls } = fakeApi(routes(), { signedIn: true });
    renderApp(client, '/achievements');
    expect(await screen.findByText('Level 5: Competitor')).toBeInTheDocument();
    expect(screen.getByText('260 XP to Contender')).toBeInTheDocument();
    expect(screen.getByText('1,240 XP')).toBeInTheDocument();
    expect(screen.getByText('Now 6')).toBeInTheDocument();
    expect(screen.getByText('7.41 s, beating 7.62')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 earned')).toBeInTheDocument();
    const locked = screen.getByRole('listitem', { name: /Test Veteran: Not yet earned/ });
    expect(within(locked).getByText('7 of 10')).toBeInTheDocument();
    expect(within(locked).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '7');
    expect(screen.getByRole('listitem', { name: /First Steps: Earned once/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark new badges as seen' }));
    await waitFor(() => expect(calls.some((c) => c.path === `/gamification/athlete/${ATH}/seen`)).toBe(true));
  });

  it("shows the athlete's own board with shared ranks, context and the formula, without category pickers", async () => {
    const { client } = fakeApi(routes(), { signedIn: true });
    renderApp(client, '/achievements');
    await userEvent.click(await screen.findByRole('tab', { name: 'Leaderboards' }));
    expect(await screen.findByText(/XP earned this season from attending training/)).toBeInTheDocument();
    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('(tied)')).toHaveLength(2);
    expect(within(table).getByText('Priya S.')).toBeInTheDocument();
    expect(within(table).getByText('You')).toBeInTheDocument();
    expect(within(table).getByText('Late maturer')).toBeInTheDocument();
    expect(screen.queryByLabelText('Sport')).not.toBeInTheDocument();
    expect(screen.getByText(/Same sport, age category and sex only/)).toBeInTheDocument();
  });

  it('explains record distances and the category standing in English and Hindi', async () => {
    const { client } = fakeApi(routes(), { signedIn: true });
    renderApp(client, '/achievements');
    await userEvent.click(await screen.findByRole('tab', { name: 'Records' }));
    expect(await screen.findByText('You hold the institution record.')).toBeInTheDocument();
    expect(screen.getByText('0.29 s from the district record (7.12, Priya S.).')).toBeInTheDocument();
    expect(screen.getByText('Better than 82% of the 12 in your district category.')).toBeInTheDocument();
    await i18n.changeLanguage('hi');
    expect(await screen.findByText('संस्थान रिकॉर्ड आपके नाम है।')).toBeInTheDocument();
    expect(screen.getByText('ज़िला रिकॉर्ड (7.12, Priya S.) से 0.29 s दूर।')).toBeInTheDocument();
  });

  it('says how many more people a hidden board needs', async () => {
    const { client } = fakeApi(
      {
        ...routes(),
        'GET /leaderboards/ATH_XP': () => ({
          status: 200,
          body: xpBoard({ hidden: true, participants: 3, entries: [] }),
        }),
      },
      { signedIn: true },
    );
    renderApp(client, '/achievements');
    await userEvent.click(await screen.findByRole('tab', { name: 'Leaderboards' }));
    expect(
      await screen.findByText('This board opens once 5 people take part. 3 so far.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('staff and coach views (P16-T05, D5)', () => {
  it('asks staff for one sport, age category and sex before showing an athlete board', async () => {
    let query = '';
    const { client } = fakeApi(
      {
        ...common(meFor('district_officer', { 'gamification.view': 'dist', 'athletes.view': 'dist' })),
        'GET /leaderboards/ATH_XP': (_b, url) => {
          query = url.search;
          return { status: 200, body: xpBoard() };
        },
      },
      { signedIn: true },
    );
    renderApp(client, '/achievements');
    expect(await screen.findByText(/A board only ever compares one group/)).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'My achievements' })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Sport'), SPORT);
    await userEvent.selectOptions(screen.getByLabelText('Age category'), 'U16');
    await userEvent.selectOptions(screen.getByLabelText('Sex'), 'F');
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(query).toContain(`sportId=${SPORT}`);
    expect(query).toContain('ageCategory=U16');
    expect(query).toContain('sex=F');
  });

  it('shows a coach only their own place and the spread of the others', async () => {
    const coachBoard = xpBoard({
      definition: { ...xpBoard().definition, code: 'COACH_XP', nameEn: 'Coach practice XP' },
      category: null,
      participants: 12,
      entries: [
        {
          rank: 3,
          tied: false,
          subjectId: COACH,
          name: 'Ravi Kumar',
          isSelf: true,
          value: 420,
          context: { relativeAgeQuarter: null, maturityCategory: null },
        },
      ],
      distribution: [800, 640, 420, 300, 120],
    });
    const { client } = fakeApi(
      {
        ...common(meFor('coach', { 'gamification.view': 'own_only' })),
        'GET /gamification/me': () => ({ status: 200, body: { subjectType: 'coach', subjectId: COACH } }),
        [`GET /gamification/coach/${COACH}`]: () => ({
          status: 200,
          body: { ...profile, subjectType: 'coach', subjectId: COACH, personalRecords: [], level: null },
        }),
        'GET /leaderboards/COACH_XP': () => ({ status: 200, body: coachBoard }),
      },
      { signedIn: true },
    );
    renderApp(client, '/achievements');
    expect(await screen.findByText('Badge cabinet')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Records' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Leaderboards' }));
    await userEvent.selectOptions(await screen.findByLabelText('Leaderboard'), 'COACH_XP');
    expect(await screen.findByText('You are number 3 of 12.')).toBeInTheDocument();
    expect(screen.getByText('The others: highest 800, middle 420, lowest 120.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
