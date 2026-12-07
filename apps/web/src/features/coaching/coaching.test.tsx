import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CoachReview, Funnel, ReviewPeriod } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const COACH = '0190a000-0000-7000-8000-0000000000c1';
const OTHER = '0190a000-0000-7000-8000-0000000000c2';
const SPORT = '0190a000-0000-7000-8000-0000000000a1';
const SURVEY = '0190a000-0000-7000-8000-0000000000f1';
const REQ = '0190a000-0000-7000-8000-0000000000b1';
const ACTION = '0190a000-0000-7000-8000-0000000000e1';

const base = (role: Parameters<typeof meFor>[0], caps: Record<string, string>) => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: meFor(role, caps) }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
  'GET /registry/lookups': () => ({
    status: 200,
    body: {
      sports: [{ id: SPORT, name: 'Athletics', nameHi: 'एथलेटिक्स', code: 'ATH' }],
      divisions: [],
      districts: [],
      blocks: [],
      facilityTypes: [],
      reasonCodes: {},
      consentNotice: null,
      institutionTypes: [],
      employmentTypes: [],
      facilityConditions: [],
    },
  }),
  [`GET /coaches/${COACH}`]: () => ({
    status: 200,
    body: {
      id: COACH,
      humanId: 'UP-COA-000011',
      nameEn: 'Ravi Kumar',
      nameHi: null,
      institutionName: 'Barabanki Stadium',
      institutionNameHi: null,
    },
  }),
});

const COACH_CAPS = { 'coach_dev.self': 'own_only', 'coach_dev.view': 'own_only', 'coaches.view': 'own_only' };
const DO_CAPS = { 'coach_dev.view': 'dist', 'coach_dev.manage': 'dist', 'coaches.view': 'dist' };

const period = (over: Partial<ReviewPeriod> = {}): ReviewPeriod => ({
  periodEnd: '2026-09-30',
  sportId: SPORT,
  sportName: 'Athletics',
  sportNameHi: 'एथलेटिक्स',
  shown: true,
  insufficientReasons: [],
  nAthletes: 12,
  exposureMonths: 10.4,
  retention: 0.92,
  attendance: 0.81,
  context: {
    athletes: 14,
    baselineMean: -0.31,
    shareBelowAverage: 0.64,
    ageMean: 13.2,
    ageMin: 11.5,
    ageMax: 15.1,
    facilityIndex: 42,
    groupSize: 14,
    windowStart: '2025-09-30',
  },
  descriptive: {
    estimate: 0.18,
    lower: 0.02,
    upper: 0.34,
    probabilityAbove: null,
    category: 'as_expected',
    influenceFlipped: false,
  },
  index: {
    estimate: 0.21,
    lower: 0.06,
    upper: 0.37,
    probabilityAbove: 0.94,
    category: 'above',
    influenceFlipped: false,
  },
  modelVersion: 'cdi-eb-v1',
  sharedAt: '2026-10-08T00:00:00.000Z',
  shared: false,
  ...over,
});

const review = (over: Partial<CoachReview> = {}): CoachReview => ({
  coachId: COACH,
  own: true,
  periods: [period()],
  notes: [],
  ...over,
});

const coachRoutes = (r: CoachReview) => ({
  ...base('coach', COACH_CAPS),
  'GET /coaching/me': () => ({ status: 200, body: { coachId: COACH } }),
  [`GET /coaching/coaches/${COACH}/review`]: () => ({ status: 200, body: r }),
  [`GET /coaching/coaches/${COACH}/position`]: () => ({
    status: 200,
    body: {
      periodEnd: '2026-09-30',
      own: [{ ...period(), n: 12, y: 0.21, estimate: 0.21, lower: 0.06, upper: 0.37, category: 'above' }],
      others: [
        { n: 9, y: -0.1 },
        { n: 15, y: 0.05 },
      ],
      limits: [9, 12, 15].map((n) => ({
        n,
        bands: [{ level: 0.95, lower: -0.5 / Math.sqrt(n), upper: 0.5 / Math.sqrt(n) }],
      })),
    },
  }),
  [`GET /coaching/coaches/${COACH}/history`]: () => ({ status: 200, body: { index: [], metrics: [] } }),
});

describe('coach development: the coach', () => {
  it('shows the review with ranges and context, privately until shared, and lets the coach share and add a note', async () => {
    const user = userEvent.setup();
    const api = fakeApi(
      {
        ...coachRoutes(review()),
        [`POST /coaching/coaches/${COACH}/reviews/2026-09-30/share`]: () => ({
          status: 200,
          body: { shared: 2 },
        }),
        [`POST /coaching/coaches/${COACH}/notes`]: () => ({
          status: 201,
          body: { id: '0190a000-0000-7000-8000-0000000000d9' },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/coaching/me');
    expect(await screen.findByRole('heading', { name: 'My development' })).toBeInTheDocument();
    const card = (await screen.findByText('Development index')).closest('section')!;
    expect(within(card).getByText('+0.21 (80% range +0.06 to +0.37)')).toBeInTheDocument();
    expect(within(card).getByText('94% likely above the average coach')).toBeInTheDocument();
    expect(within(card).getByText('Above expected')).toBeInTheDocument();
    expect(within(card).getByText('As expected')).toBeInTheDocument();
    expect(within(card).getByText('64%')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('it is never a ranking');
    expect(screen.getByText(/Only you can see this until/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Your position among coaches' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Share now' }));
    await waitFor(() =>
      expect(api.calls.some((c) => c.path === `/coaching/coaches/${COACH}/reviews/2026-09-30/share`)).toBe(
        true,
      ),
    );

    await user.type(screen.getByLabelText('Context note'), 'Track closed for repairs in August');
    await user.selectOptions(screen.getByLabelText('Review period'), '2026-09-30');
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.path === `/coaching/coaches/${COACH}/notes`)?.body).toEqual({
        text: 'Track closed for repairs in August',
        periodEnd: '2026-09-30',
      }),
    );
  });

  it('shows no numbers when there is not enough data, only the reason', async () => {
    const api = fakeApi(
      coachRoutes(
        review({
          periods: [
            period({
              shown: false,
              insufficientReasons: ['few_athletes'],
              descriptive: null,
              index: null,
              shared: true,
            }),
          ],
        }),
      ),
      { signedIn: true },
    );
    renderApp(api.client, '/coaching/me');
    expect(await screen.findByText(/Too few athletes with two or more assessments/)).toBeInTheDocument();
    expect(screen.queryByText('Development index')).toBeNull();
    expect(screen.queryByText(/\(80% range/)).toBeNull();
    expect(screen.getByText(/Shared on/)).toBeInTheDocument();
  });

  it('sends a request to the district officer', async () => {
    const user = userEvent.setup();
    const api = fakeApi(
      {
        ...coachRoutes(review()),
        [`GET /coaching/coaches/${COACH}/plans`]: () => ({ status: 200, body: [] }),
        'GET /coaching/requests': () => ({ status: 200, body: [] }),
        [`POST /coaching/coaches/${COACH}/requests`]: () => ({
          status: 201,
          body: { id: REQ, status: 'submitted' },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/coaching/me');
    await user.click(await screen.findByRole('tab', { name: 'Plans and requests' }));
    expect(await screen.findByText('No development plan yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record plan' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'New request' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Type'), 'assistant');
    await user.type(within(dialog).getByLabelText('Justification'), 'Squad of 24 needs a second coach');
    await user.click(within(dialog).getByRole('button', { name: 'Send request' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === 'POST' && c.path.endsWith('/requests'))?.body).toEqual({
        type: 'assistant',
        justification: 'Squad of 24 needs a second coach',
      }),
    );
  });
});

const funnel: Funnel = {
  periodEnd: '2026-09-30',
  points: [
    {
      coachId: OTHER,
      humanId: 'UP-COA-000012',
      nameEn: 'Zoya Khan',
      nameHi: null,
      sportId: SPORT,
      sportName: 'Athletics',
      sportNameHi: null,
      n: 15,
      y: 0.05,
      estimate: 0.05,
      lower: -0.1,
      upper: 0.2,
      category: 'as_expected',
    },
    {
      coachId: COACH,
      humanId: 'UP-COA-000011',
      nameEn: 'Ravi Kumar',
      nameHi: null,
      sportId: SPORT,
      sportName: 'Athletics',
      sportNameHi: null,
      n: 12,
      y: 0.21,
      estimate: 0.21,
      lower: 0.06,
      upper: 0.37,
      category: 'above',
    },
  ],
  limits: [12, 15].map((n) => ({ n, bands: [{ level: 0.95, lower: -0.1, upper: 0.1 }] })),
  counts: { above: 1, as_expected: 1, below: 0, insufficient: 4 },
};

describe('coach development: officials', () => {
  it('shows coaches on a funnel plot and lists them by name, with overdue actions, and opens the survey', async () => {
    const user = userEvent.setup();
    const api = fakeApi(
      {
        ...base('district_officer', DO_CAPS),
        'GET /coaching/funnel': () => ({ status: 200, body: funnel }),
        'GET /coaching/plan-actions/overdue': () => ({
          status: 200,
          body: [
            {
              id: ACTION,
              planId: ACTION,
              coachId: COACH,
              coachHumanId: 'UP-COA-000011',
              coachNameEn: 'Ravi Kumar',
              coachNameHi: null,
              type: 'course',
              description: 'NIS refresher course',
              ownerName: null,
              dueOn: '2026-11-30',
            },
          ],
        }),
        'POST /coaching/surveys': () => ({ status: 200, body: { opened: 8, skipped: 1 } }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/coaching');
    expect(
      await screen.findByRole('heading', { name: 'Coaches against expected progress' }),
    ).toBeInTheDocument();
    expect(screen.getByText('4 coaches without enough data')).toBeInTheDocument();
    const list = screen.getByRole('heading', { name: 'Coach', level: 2 }).closest('section')!;
    expect(
      within(list)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Ravi Kumar', 'Zoya Khan']);
    expect(within(list).getByRole('link', { name: 'Ravi Kumar' })).toHaveAttribute(
      'href',
      `/coaches/${COACH}/development`,
    );
    expect(await screen.findByText(/NIS refresher course/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View as table' }));
    const table = screen.getByRole('table', { name: /Coaches against expected progress/ });
    const units = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((r) => within(r).getAllByRole('cell')[0]!.textContent);
    expect(units).toEqual(['Ravi Kumar (Athletics)', 'Zoya Khan (Athletics)']);

    await user.click(screen.getByRole('button', { name: 'Open survey' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Term'), '2026 term 2');
    await user.clear(within(dialog).getByLabelText('Opens on'));
    await user.type(within(dialog).getByLabelText('Opens on'), '2026-12-07');
    await user.type(within(dialog).getByLabelText('Closes on'), '2026-12-21');
    await user.click(within(dialog).getByRole('button', { name: 'Open survey' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.path === '/coaching/surveys')?.body).toEqual({
        term: '2026 term 2',
        opensOn: '2026-12-07',
        closesOn: '2026-12-21',
      }),
    );
    expect(await screen.findByText(/Survey opened for 8 coaches/)).toBeInTheDocument();
  });

  it('records a plan, closes an action and decides a request with a reason', async () => {
    const user = userEvent.setup();
    const api = fakeApi(
      {
        ...base('district_officer', DO_CAPS),
        [`GET /coaching/coaches/${COACH}/review`]: () => ({ status: 200, body: review({ own: false }) }),
        [`GET /coaching/coaches/${COACH}/history`]: () => ({ status: 200, body: { index: [], metrics: [] } }),
        [`GET /coaching/coaches/${COACH}/plans`]: () => ({
          status: 200,
          body: [
            {
              id: ACTION,
              reviewPeriodEnd: '2026-06-30',
              agreedOn: '2026-07-10',
              status: 'agreed',
              actions: [
                {
                  id: ACTION,
                  type: 'mentoring',
                  description: 'Monthly session with the senior coach',
                  ownerUserId: null,
                  ownerName: 'Ravi Kumar',
                  dueOn: '2026-11-30',
                  status: 'open',
                  completedOn: null,
                  overdue: true,
                },
              ],
            },
          ],
        }),
        [`POST /coaching/coaches/${COACH}/plans`]: () => ({ status: 201, body: { id: REQ, actions: 1 } }),
        [`PATCH /coaching/plan-actions/${ACTION}`]: () => ({
          status: 200,
          body: { id: ACTION, status: 'done', planCompleted: true },
        }),
        'GET /coaching/requests': () => ({
          status: 200,
          body: [
            {
              id: REQ,
              coachId: COACH,
              coachHumanId: 'UP-COA-000011',
              coachNameEn: 'Ravi Kumar',
              coachNameHi: null,
              decidedByName: null,
              type: 'equipment',
              justification: 'Starting blocks for the sprint group',
              status: 'submitted',
              decisionReason: null,
              decidedAt: null,
              createdAt: '2026-12-01T05:00:00.000Z',
              dueAt: '2026-12-15T05:00:00.000Z',
              overdue: false,
            },
          ],
        }),
        [`POST /coaching/requests/${REQ}/decision`]: () => ({
          status: 200,
          body: { id: REQ, status: 'approved' },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, `/coaches/${COACH}/development`);
    expect(await screen.findByRole('heading', { name: 'Coach development: Ravi Kumar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share now' })).toBeNull();
    expect(screen.queryByLabelText('Context note')).toBeNull();
    await user.click(screen.getByRole('tab', { name: 'Plans and requests' }));
    expect(await screen.findByText('Overdue')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark done' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ status: 'done' }),
    );

    await user.click(screen.getByRole('button', { name: 'Record plan' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Type'), 'equipment');
    await user.type(within(dialog).getByLabelText('What will be done'), 'Hurdles for the squad');
    await user.type(within(dialog).getByLabelText('Due on'), '2027-01-31');
    await user.click(within(dialog).getByRole('button', { name: 'Save plan' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === 'POST' && c.path.endsWith('/plans'))?.body).toEqual({
        reviewPeriodEnd: '2026-09-30',
        actions: [{ type: 'equipment', description: 'Hurdles for the squad', dueOn: '2027-01-31' }],
      }),
    );

    expect(await screen.findByText('Starting blocks for the sprint group')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Decide' }));
    const decide = await screen.findByRole('dialog');
    const submit = within(decide).getByRole('button', { name: 'Decide' });
    expect(submit).toBeDisabled();
    await user.type(within(decide).getByLabelText('Reason'), 'Within this year’s budget');
    await user.click(submit);
    await waitFor(() =>
      expect(api.calls.find((c) => c.path.endsWith('/decision'))?.body).toEqual({
        decision: 'approved',
        reason: 'Within this year’s budget',
      }),
    );
  });

  it('offers the category filter on the coach search to officials only', async () => {
    const official = fakeApi(
      {
        ...base('district_officer', DO_CAPS),
        'GET /coaches': () => ({ status: 200, body: { items: [], nextCursor: null } }),
      },
      { signedIn: true },
    );
    const { unmount } = renderApp(official.client, '/coaches?category=below');
    expect(await screen.findByLabelText('Development category')).toBeInTheDocument();
    await waitFor(() =>
      expect(official.calls.some((c) => c.path === '/coaches' && c.method === 'GET')).toBe(true),
    );
    unmount();
    const coach = fakeApi(
      {
        ...base('coach', COACH_CAPS),
        'GET /coaches': () => ({ status: 200, body: { items: [], nextCursor: null } }),
      },
      { signedIn: true },
    );
    renderApp(coach.client, '/coaches');
    expect(await screen.findByLabelText('Sport')).toBeInTheDocument();
    expect(screen.queryByLabelText('Development category')).toBeNull();
  });
});

describe('coach feedback survey: the athlete', () => {
  it('needs every item answered before sending fixed 1–5 scores', async () => {
    const user = userEvent.setup();
    const api = fakeApi(
      {
        ...base('athlete', { 'feedback.respond': 'self' }),
        'GET /coaching/surveys/mine': () => ({
          status: 200,
          body: {
            items: [
              { code: 'explains', textEn: 'My coach explains clearly', textHi: 'मेरे कोच स्पष्ट समझाते हैं' },
              { code: 'safe', textEn: 'I feel safe at training', textHi: 'प्रशिक्षण में मैं सुरक्षित महसूस करता हूँ' },
            ],
            surveys: [
              {
                id: SURVEY,
                term: '2026 term 2',
                closesOn: '2026-12-21',
                coachId: COACH,
                coachNameEn: 'Ravi Kumar',
                coachNameHi: null,
              },
            ],
          },
        }),
        [`POST /coaching/surveys/${SURVEY}/responses`]: () => ({
          status: 201,
          body: { surveyId: SURVEY, recorded: true },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/coaching/survey');
    expect(await screen.findByText('Coach: Ravi Kumar')).toBeInTheDocument();
    expect(screen.getByText(/Your answers are anonymous/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    const send = screen.getByRole('button', { name: 'Send answers' });
    const first = screen.getByRole('group', { name: 'My coach explains clearly' });
    await user.click(within(first).getByLabelText('Agree'));
    expect(send).toBeDisabled();
    const second = screen.getByRole('group', { name: 'I feel safe at training' });
    await user.click(within(second).getByLabelText('Strongly agree'));
    await user.click(send);
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === 'POST')?.body).toEqual({ scores: { explains: 4, safe: 5 } }),
    );
    expect(await screen.findByText(/recorded anonymously/)).toBeInTheDocument();
  });
});
