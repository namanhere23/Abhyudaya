import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';
import { pressKey } from './NumericKeypad';
import { Stopwatch } from './Stopwatch';
import { availableActions } from './EventControls';
import { findAthlete } from './StationPage';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const EVENT_ID = '0190a000-0000-7000-8000-0000000000b1';
const BATTERY = '0190a000-0000-7000-8000-0000000000b2';
const JUMP_V = '0190a000-0000-7000-8000-0000000000b3';
const SPRINT_V = '0190a000-0000-7000-8000-0000000000b4';
const ASHA = '0190a000-0000-7000-8000-0000000000e1';
const RAVI = '0190a000-0000-7000-8000-0000000000e2';
const NEHA = '0190a000-0000-7000-8000-0000000000e3';
const HELD = '0190a000-0000-7000-8000-0000000000d1';

const test = (over: Record<string, unknown>) => ({
  testId: over.id,
  quality: 'Power',
  equipment: null,
  minAge: 9,
  maxAge: 99,
  sportCodes: [],
  isGrowth: false,
  videoKind: null,
  sortOrder: 1,
  validFrom: '2025-01-01',
  active: true,
  version: 1,
  ...over,
});
const JUMP = test({
  id: JUMP_V,
  testCode: 'BROAD_JUMP',
  nameEn: 'Standing broad jump',
  nameHi: 'खड़े होकर लंबी कूद',
  unit: 'cm',
  direction: 'higher',
  decimals: 0,
  protocolEn: 'Jump forward from behind the line with both feet.',
  protocolHi: 'रेखा के पीछे से दोनों पैरों से आगे कूदें।',
  attempts: 3,
  scoringRule: 'best',
  plausibility: [{ ageMin: 9, ageMax: 99, min: 60, max: 330 }],
  typicalError: 6,
  methods: ['manual'],
});
const SPRINT = test({
  id: SPRINT_V,
  testCode: 'SPRINT_50M',
  nameEn: '50 m sprint',
  nameHi: '50 मीटर दौड़',
  unit: 's',
  direction: 'lower',
  decimals: 2,
  protocolEn: 'Sprint 50 m from a standing start.',
  protocolHi: 'खड़े होकर शुरुआत से 50 मीटर दौड़ें।',
  attempts: 2,
  scoringRule: 'best',
  plausibility: [{ ageMin: 9, ageMax: 99, min: 5.4, max: 14 }],
  typicalError: 0.12,
  methods: ['hand_timed', 'electronic'],
});
const athlete = (id: string, humanId: string, nameEn: string, over: Record<string, unknown> = {}) => ({
  id,
  humanId,
  nameEn,
  nameHi: null,
  sex: 'F',
  dateOfBirth: '2012-05-01',
  age: 14.2,
  batteryId: BATTERY,
  canRecord: true,
  previous: { BROAD_JUMP: 180, SPRINT_50M: 8.1 },
  results: {},
  ...over,
});
const EVENT = {
  id: EVENT_ID,
  institutionId: '0190a000-0000-7000-8000-0000000000c1',
  institutionName: 'Sports Hostel Lucknow',
  squadId: '0190a000-0000-7000-8000-0000000000a1',
  squadName: 'U14 Morning',
  batteryId: null,
  batteryCode: null,
  batteryName: null,
  batteryNameHi: null,
  name: null,
  scheduledOn: '2026-12-07',
  heldOn: null,
  surface: 'grass',
  indoor: false,
  temperatureC: 24,
  timingMethod: 'electronic',
  administratorUserId: null,
  status: 'in_progress',
  version: 2,
  results: 1,
  held: 0,
};
const STATION = {
  retestWindowDays: 7,
  event: EVENT,
  tests: [JUMP, SPRINT],
  batteries: [
    { id: BATTERY, code: 'SGB', nameEn: 'Core', nameHi: 'मुख्य', tests: ['BROAD_JUMP', 'SPRINT_50M'] },
  ],
  settings: {
    outlierTypicalErrors: 3,
    exceptionalPercentile: 99,
    handTiming: { SPRINT_50M: 0.24 },
    exceptionalValues: {},
  },
  norms: [],
  athletes: [
    athlete(ASHA, 'UPA-26-000001-1', 'Asha Verma'),
    athlete(RAVI, 'UPA-26-000002-2', 'Ravi Kumar'),
    athlete(NEHA, 'UPA-26-000003-3', 'Neha Singh', { canRecord: false }),
  ],
};

function server(extra: Parameters<typeof fakeApi>[0] = {}, caps: Record<string, string> = {}) {
  return fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({
        status: 200,
        body: meFor('coach', {
          'results.view': 'own',
          'results.enter': 'own',
          'assessments.manage': 'own',
          ...caps,
        }),
      }),
      [`GET /assessments/events/${EVENT_ID}/station`]: () => ({ status: 200, body: STATION }),
      'POST /results': (body) => ({
        status: 200,
        body: {
          id: (body as { id: string }).id,
          value: 186,
          status: 'valid',
          exceptional: false,
          verification: 'unverified',
          created: true,
          feedback: null,
        },
      }),
      ...extra,
    },
    { signedIn: true },
  );
}

describe('station helpers', () => {
  it('keeps typed values valid numbers with the test’s decimals', () => {
    let v = '';
    for (const k of ['0', '7', '.', '9', '1', '2']) v = pressKey(v, k, 2);
    expect(v).toBe('7.91');
    expect(pressKey('186', '.', 0)).toBe('186');
    expect(pressKey('7.9', 'back', 2)).toBe('7.');
    expect(pressKey('7.9', 'clear', 2)).toBe('');
  });

  it('finds an athlete from a scanned card payload, the end of the ID, or a name', () => {
    const as = STATION.athletes as Parameters<typeof findAthlete>[0];
    expect(findAthlete(as, 'khel:v1:UPA-26-000002-2:sig')?.id).toBe(RAVI);
    expect(findAthlete(as, '000003-3')?.id).toBe(NEHA);
    expect(findAthlete(as, 'asha')?.id).toBe(ASHA);
    expect(findAthlete(as, 'nobody')).toBeUndefined();
  });

  it('keeps locking and reopening for supervisors', () => {
    const ev = { ...EVENT, status: 'submitted' } as Parameters<typeof availableActions>[0];
    expect(availableActions(ev, 'own')).toEqual([]);
    expect(availableActions(ev, 'inst')).toEqual(['lock', 'reopen']);
    expect(availableActions({ ...ev, status: 'in_progress' }, 'own')).toEqual(['submit']);
    expect(availableActions({ ...ev, status: 'planned', results: 0 }, 'own')).toEqual(['start']);
    expect(availableActions(ev, undefined)).toEqual([]);
  });
});

describe('stopwatch', () => {
  it('records laps and puts the elapsed seconds into the attempt', async () => {
    let clock = 0;
    const used: number[] = [];
    const user = userEvent.setup();
    render(<Stopwatch now={() => clock} onUse={(s) => used.push(s)} />);
    await user.click(screen.getByRole('button', { name: 'Start' }));
    clock = 2_340;
    await user.click(screen.getByRole('button', { name: 'Lap' }));
    clock = 7_912;
    await user.click(screen.getByRole('button', { name: 'Stop' }));
    expect(within(screen.getByRole('list', { name: 'Laps' })).getByText('1: 2.34')).toBeInTheDocument();
    expect(screen.getByTestId('stopwatch-time')).toHaveTextContent('7.91');
    await user.click(screen.getByRole('button', { name: 'Use 7.91 s' }));
    expect(used).toEqual([7.91]);
  });
});

describe('test station', () => {
  it('enters attempts on the number pad, shows the instant check and saves into the test day', async () => {
    const api = server();
    const user = userEvent.setup();
    renderApp(api.client, `/assessments/events/${EVENT_ID}`);
    await user.click(await screen.findByRole('button', { name: /Asha Verma/ }));
    const pad = screen.getByRole('group', { name: 'Number pad' });
    for (const k of ['1', '8', '6']) await user.click(within(pad).getByRole('button', { name: k }));
    expect(screen.getByText('Counts: 186 cm')).toBeInTheDocument();
    const strip = screen.getByTestId('validation-strip');
    expect(strip).toHaveTextContent('Expected 60–330 cm');
    expect(strip).toHaveTextContent('+6 cm since last time (1 typical errors)');
    expect(strip).toHaveTextContent('No norms yet');

    await user.click(screen.getByRole('button', { name: 'Save and next' }));
    const post = await until(() => api.calls.find((c) => c.method === 'POST' && c.path === '/results'));
    expect(post.body).toMatchObject({
      athleteId: ASHA,
      testVersionId: JUMP_V,
      eventId: EVENT_ID,
      attempts: [186],
      method: 'manual',
      status: 'valid',
      confirmedOutlier: false,
    });
    // The next athlete still to test is selected; Neha has no consent and is skipped.
    expect(await screen.findByRole('button', { name: /Ravi Kumar/, current: true })).toBeInTheDocument();
  });

  it('sends the actual retest date and the result being replaced', async () => {
    const first = {
      ...STATION.athletes[0]!,
      results: { BROAD_JUMP: { id: HELD, measuredOn: '2025-12-01', method: 'manual', value: 180 } },
    };
    const station = {
      ...STATION,
      event: { ...EVENT, heldOn: '2025-12-01' },
      retestWindowDays: 3,
      athletes: [first],
    };
    const api = server({
      [`GET /assessments/events/${EVENT_ID}/station`]: () => ({ status: 200, body: station }),
    });
    const user = userEvent.setup();
    renderApp(api.client, `/assessments/events/${EVENT_ID}`);
    await user.click(await screen.findByRole('button', { name: /Asha Verma/ }));
    const date = screen.getByLabelText('Date the measurement was taken');
    expect(date).toHaveAttribute('max', '2025-12-04');
    fireEvent.change(date, { target: { value: '2025-12-04' } });
    await user.type(screen.getByRole('textbox', { name: 'Attempt 1' }), '186');
    await user.click(screen.getByRole('button', { name: 'Save and next' }));
    const post = await until(() => api.calls.find((c) => c.path === '/results' && c.method === 'POST'));
    expect(post.body).toMatchObject({ measuredOn: '2025-12-04', supersedesId: HELD, eventId: EVENT_ID });
  });

  it('blocks a big change until the tester confirms it', async () => {
    const api = server();
    const user = userEvent.setup();
    renderApp(api.client, `/assessments/events/${EVENT_ID}`);
    await user.click(await screen.findByRole('button', { name: /Ravi Kumar/ }));
    const attempt1 = screen.getByRole('textbox', { name: 'Attempt 1' });
    await user.type(attempt1, '220');
    expect(screen.getByTestId('validation-strip')).toHaveTextContent('A big change since last time');
    const save = screen.getByRole('button', { name: 'Save and next' });
    expect(save).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'I re-checked this value and it is correct' }));
    expect(save).toBeEnabled();
    await user.click(save);
    const post = await until(() => api.calls.find((c) => c.method === 'POST' && c.path === '/results'));
    expect(post.body).toMatchObject({ attempts: [220], confirmedOutlier: true });
  });

  it('shows the stopwatch for hand timing and the hand-timing adjustment', async () => {
    const api = server();
    const user = userEvent.setup();
    renderApp(api.client, `/assessments/events/${EVENT_ID}`);
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Test' }), 'SPRINT_50M');
    await user.click(screen.getByRole('button', { name: /Asha Verma/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Method' }), 'hand_timed');
    expect(screen.getByRole('region', { name: 'Stopwatch' })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Attempt 1' }), '7.90');
    expect(screen.getByTestId('validation-strip')).toHaveTextContent(
      'Stopwatch 7.90 s counts as 8.14 s electronic',
    );
  });
});

describe('verification', () => {
  const held = (over: Record<string, unknown> = {}) => [
    {
      id: HELD,
      athleteId: ASHA,
      humanId: 'UPA-26-000001-1',
      nameEn: 'Asha Verma',
      nameHi: null,
      institutionName: 'Sports Hostel Lucknow',
      testCode: 'BROAD_JUMP',
      testName: 'Standing broad jump',
      testNameHi: 'खड़े होकर लंबी कूद',
      value: 296,
      unit: 'cm',
      method: 'manual',
      measuredOn: '2026-12-07',
      eventId: EVENT_ID,
      verification: 'evidence_attached',
      hasEvidence: true,
      ...over,
    },
  ];

  it('lets the district verify a held result once evidence is attached', async () => {
    const api = fakeApi(
      {
        'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
        'GET /me': () => ({
          status: 200,
          body: meFor('district_officer', { 'results.view': 'dist', 'results.verify': 'dist' }),
        }),
        'GET /results/held': () => ({ status: 200, body: held() }),
        [`POST /results/${HELD}/verification`]: () => ({
          status: 200,
          body: { id: HELD, verification: 'verified' },
        }),
      },
      { signedIn: true },
    );
    const user = userEvent.setup();
    renderApp(api.client, '/assessments/verification');
    expect(await screen.findByText('Waiting for district verification')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Attach evidence' })).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Note (optional)' }), 'Video checked');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    const post = await until(() => api.calls.find((c) => c.path === `/results/${HELD}/verification`));
    expect(post.body).toEqual({ decision: 'verified', note: 'Video checked' });
    expect(api.calls.find((c) => c.path === '/results/held')).toBeTruthy();
  });

  it('cannot verify without evidence', async () => {
    const api = fakeApi(
      {
        'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
        'GET /me': () => ({
          status: 200,
          body: meFor('district_officer', { 'results.view': 'dist', 'results.verify': 'dist' }),
        }),
        'GET /results/held': () => ({
          status: 200,
          body: held({ verification: 'unverified', hasEvidence: false }),
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/assessments/verification');
    expect(await screen.findByRole('button', { name: 'Verify' })).toBeDisabled();
  });
});

/** Waits until `fn` returns a value (saves are async). */
async function until<T>(fn: () => T | undefined): Promise<T> {
  let out: T | undefined;
  await waitFor(() => {
    out = fn();
    if (out === undefined) throw new Error('not yet');
  });
  return out!;
}
