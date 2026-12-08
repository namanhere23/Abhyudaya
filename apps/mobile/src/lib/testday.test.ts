import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  resultPayloadSchema,
  type ReferenceBattery,
  type ReferenceTest,
  type SyncReferencePack,
} from '@khel/core';
import { nodeSqlite } from '../test/node-sqlite';
import { OfflineStore } from '../offline/store';
import { localResults, openEvents, testDayAthletes } from '../offline/repos';
import {
  batteryFor,
  canTest,
  feedbackSettings,
  instantFeedback,
  parseAttempts,
  previousValue,
  bestValue,
  isPersonalBest,
  resultOn,
  resultPayload,
  testsForSquad,
  type LocalResult,
} from './testday';

const HOCKEY = '0190a000-0000-7000-8000-0000000000c1';
const test = (over: Partial<ReferenceTest>): ReferenceTest => ({
  id: `v-${over.testCode}`,
  testCode: 'X',
  version: 1,
  nameEn: 'x',
  nameHi: 'x',
  quality: 'q',
  unit: 'cm',
  direction: 'higher',
  decimals: 0,
  attempts: 3,
  scoringRule: 'best',
  plausibility: [],
  typicalError: 1,
  minAge: 6,
  maxAge: 99,
  sportCodes: [],
  methods: ['manual'],
  isGrowth: false,
  protocolEn: 'p',
  protocolHi: 'p',
  sortOrder: 1,
  ...over,
});
const JUMP = test({
  testCode: 'BROAD_JUMP',
  typicalError: 6,
  plausibility: [{ ageMin: 9, ageMax: 99, min: 60, max: 330 }],
  sortOrder: 3,
});
const SPRINT = test({
  testCode: 'SPRINT_50M',
  unit: 's',
  direction: 'lower',
  decimals: 2,
  attempts: 2,
  typicalError: 0.12,
  methods: ['hand_timed', 'electronic'],
  plausibility: [{ ageMin: 9, ageMax: 99, min: 5.4, max: 14 }],
  sortOrder: 1,
});
const DRIBBLE = test({
  testCode: 'HOCKEY_DRIBBLE',
  unit: 's',
  direction: 'lower',
  decimals: 2,
  sortOrder: 9,
});
const battery = (over: Partial<ReferenceBattery>): ReferenceBattery => ({
  id: 'b',
  code: 'B',
  nameEn: 'b',
  nameHi: 'b',
  sportId: null,
  sex: null,
  ageMin: 9,
  ageMax: 18,
  priority: 0,
  active: true,
  tests: [],
  ...over,
});
const PACK: SyncReferencePack = {
  tests: [JUMP, SPRINT, DRIBBLE],
  batteries: [
    battery({ id: 'core', code: 'SGB', tests: ['SPRINT_50M', 'BROAD_JUMP'] }),
    battery({
      id: 'hockey',
      code: 'HOCKEY_U14',
      sportId: HOCKEY,
      ageMax: 14,
      tests: ['SPRINT_50M', 'HOCKEY_DRIBBLE'],
    }),
  ],
  norms: [],
  reasonCodes: [],
  settings: {
    'assessment.outlier_typical_errors': 3,
    'assessment.exceptional_percentile': 99,
    'assessment.hand_timing_adjustment_s': { SPRINT_50M: 0.24 },
    'assessment.exceptional_values': { BROAD_JUMP: 290 },
  },
};
const TODAY = '2026-12-07';
const asha = {
  id: 'a1',
  sex: 'F',
  dateOfBirth: '2013-01-10',
  consentPurposes: ['development_monitoring'],
  sportId: HOCKEY,
};
const ravi = {
  id: 'a2',
  sex: 'M',
  dateOfBirth: '2010-03-01',
  consentPurposes: ['development_monitoring'],
  sportId: HOCKEY,
};
const settings = feedbackSettings(PACK)!;

describe('test day on the phone', () => {
  it('reads feedback settings from the reference pack, and has none before the first sync', () => {
    expect(settings).toMatchObject({ outlierTypicalErrors: 3, handTiming: { SPRINT_50M: 0.24 } });
    expect(feedbackSettings(null)).toBeNull();
    expect(feedbackSettings({ ...PACK, settings: {} })).toBeNull();
  });

  it('picks each athlete’s battery by age and sport, or the test day’s fixed battery', () => {
    expect(batteryFor(PACK.batteries, asha, TODAY)?.code).toBe('HOCKEY_U14'); // 13.9 years
    expect(batteryFor(PACK.batteries, ravi, TODAY)?.code).toBe('SGB'); // 16.8 years: past the hockey band
    expect(batteryFor(PACK.batteries, asha, TODAY, 'core')?.code).toBe('SGB');
    expect(testsForSquad(PACK, [asha, ravi], TODAY).map((t) => t.testCode)).toEqual([
      'SPRINT_50M',
      'BROAD_JUMP',
      'HOCKEY_DRIBBLE',
    ]);
  });

  it('compares with the last valid result before today, hand times on the electronic scale', () => {
    const results: LocalResult[] = [
      {
        id: 'r1',
        athleteId: 'a1',
        testCode: 'SPRINT_50M',
        testVersionId: 'v',
        value: 8.3,
        method: 'electronic',
        measuredOn: '2026-06-01',
        status: 'valid',
      },
      {
        id: 'r2',
        athleteId: 'a1',
        testCode: 'SPRINT_50M',
        testVersionId: 'v',
        value: 7.9,
        method: 'hand_timed',
        measuredOn: '2026-09-01',
        status: 'valid',
      },
      {
        id: 'r3',
        athleteId: 'a1',
        testCode: 'SPRINT_50M',
        testVersionId: 'v',
        value: null,
        method: 'electronic',
        measuredOn: '2026-10-01',
        status: 'absent',
      },
      {
        id: 'r4',
        athleteId: 'a1',
        testCode: 'SPRINT_50M',
        testVersionId: 'v',
        value: 8.0,
        method: 'electronic',
        measuredOn: TODAY,
        status: 'valid',
      },
    ];
    expect(previousValue(results, PACK.tests, 'a1', 'SPRINT_50M', TODAY, settings.handTiming)).toBe(8.14);
    expect(resultOn(results, PACK.tests, 'a1', 'SPRINT_50M', TODAY)?.id).toBe('r4');
    // A correction written on the phone replaces the earlier result at once.
    const fixed = [...results, { ...results[3]!, id: 'r5', value: 8.05, supersedesId: 'r4' }];
    expect(resultOn(fixed, PACK.tests, 'a1', 'SPRINT_50M', TODAY)?.id).toBe('r5');
    // Results without a test code (written before) are matched by their test version.
    expect(
      previousValue(
        [{ ...results[0]!, testCode: undefined, testVersionId: 'v-SPRINT_50M' }],
        PACK.tests,
        'a1',
        'SPRINT_50M',
        TODAY,
        {},
      ),
    ).toBe(8.3);
  });

  it('finds the previous best on the electronic scale, for celebrating personal bests', () => {
    const results: LocalResult[] = [
      {
        id: 'b1',
        athleteId: 'a1',
        testCode: 'SPRINT_50M',
        testVersionId: 'v',
        value: 8.3,
        method: 'electronic',
        measuredOn: '2026-06-01',
        status: 'valid',
      },
      {
        id: 'b2',
        athleteId: 'a1',
        testCode: 'SPRINT_50M',
        testVersionId: 'v',
        value: 7.9,
        method: 'hand_timed',
        measuredOn: '2026-09-01',
        status: 'valid',
      },
      {
        id: 'b3',
        athleteId: 'a1',
        testCode: 'SPRINT_50M',
        testVersionId: 'v',
        value: 7.5,
        method: 'electronic',
        measuredOn: '2026-10-01',
        status: 'injured',
      },
      {
        id: 'b4',
        athleteId: 'a2',
        testCode: 'SPRINT_50M',
        testVersionId: 'v',
        value: 7.0,
        method: 'electronic',
        measuredOn: '2026-10-01',
        status: 'valid',
      },
    ];
    const best = bestValue(results, PACK.tests, 'a1', 'SPRINT_50M', TODAY, settings.handTiming);
    expect(best).toBe(8.14);
    expect(isPersonalBest(8.1, best, 'lower')).toBe(true);
    expect(isPersonalBest(8.14, best, 'lower')).toBe(false);
    expect(isPersonalBest(9, null, 'higher')).toBe(false);
    expect(isPersonalBest(9, 8, 'higher')).toBe(true);
    expect(bestValue([], PACK.tests, 'a1', 'SPRINT_50M', TODAY, {})).toBeNull();
  });

  it('gives the same instant feedback as the server, offline', () => {
    const fb = (
      attempts: number[],
      previous: number | null,
      method: 'manual' | 'hand_timed' = 'manual',
      t = JUMP,
    ) =>
      instantFeedback({
        test: t,
        attempts,
        method,
        athlete: asha,
        today: TODAY,
        previous,
        reference: PACK,
        settings,
      });
    expect(fb([170, 176, 0], 170)).toMatchObject({ value: 176, feedback: { change: 6, bigChange: false } });
    expect(fb([200], 170).feedback).toMatchObject({
      changeTypicalErrors: 5,
      bigChange: true,
      needsConfirmation: true,
    });
    expect(fb([400], null).feedback).toMatchObject({ implausible: true, exceptional: false });
    expect(fb([295], null).feedback).toMatchObject({ exceptional: true });
    expect(fb([7.9], 8.3, 'hand_timed', SPRINT).feedback).toMatchObject({
      adjustedValue: 8.14,
      change: 0.16,
    });
    expect(fb([], null)).toEqual({ value: null, feedback: null });
  });

  it('parses typed attempts and writes a payload the server accepts', () => {
    expect(parseAttempts(['7,9', '', 'x', ' 8.1 '])).toEqual([7.9, 8.1]);
    const p = resultPayload({
      id: '0190a000-0000-7000-8000-0000000000f1',
      athleteId: '0190a000-0000-7000-8000-0000000000e1',
      test: { ...JUMP, id: '0190a000-0000-7000-8000-0000000000b3' },
      eventId: null,
      attempts: [170, 176],
      method: 'manual',
      measuredOn: TODAY,
      status: 'valid',
      statusReason: null,
      supersedesId: null,
      confirmedOutlier: true,
    });
    expect(p).toMatchObject({ value: 176, testCode: 'BROAD_JUMP', confirmedOutlier: true });
    expect(resultPayloadSchema.parse(p)).not.toHaveProperty('testCode');
    const absent = resultPayload({
      ...p,
      test: JUMP,
      status: 'absent',
      attempts: [1],
      confirmedOutlier: true,
    } as never);
    expect(absent).toMatchObject({ attempts: [], value: null, confirmedOutlier: false });
  });

  it('does not test an athlete without development-monitoring consent', () => {
    expect(canTest(asha)).toBe(true);
    expect(canTest({ ...asha, consentPurposes: [] })).toBe(false);
  });
});

describe('test day repositories', () => {
  let driver: ReturnType<typeof nodeSqlite>;
  let store: OfflineStore;
  const up = (entity: string, data: Record<string, unknown>, seq: number) => ({
    entity: entity as never,
    id: String(data.id),
    seq,
    op: 'upsert' as const,
    data: { version: 1, ...data },
  });
  beforeEach(async () => {
    driver = nodeSqlite();
    store = new OfflineStore(driver);
    await store.init();
    await store.applyPull(
      [
        up('squads', { id: 'q1', institutionId: 'i1', name: 'U14 Hockey', sportId: HOCKEY }, 1),
        up(
          'athletes',
          {
            id: 'a1',
            humanId: 'UP-1',
            nameEn: 'Asha',
            status: 'active',
            sex: 'F',
            dateOfBirth: '2013-01-10',
          },
          2,
        ),
        up(
          'athletes',
          {
            id: 'a2',
            humanId: 'UP-2',
            nameEn: 'Ravi',
            status: 'active',
            sex: 'M',
            dateOfBirth: '2010-03-01',
          },
          3,
        ),
        up('enrolments', { id: 'e1', athleteId: 'a1', squadId: 'q1', status: 'active', sportId: null }, 4),
        up('enrolments', { id: 'e2', athleteId: 'a2', squadId: 'q1', status: 'exited' }, 5),
        up(
          'assessment_events',
          {
            id: 'ev1',
            squadId: 'q1',
            institutionId: 'i1',
            scheduledOn: '2026-12-10',
            status: 'planned',
            batteryId: null,
          },
          6,
        ),
        up(
          'assessment_events',
          {
            id: 'ev0',
            squadId: 'q1',
            institutionId: 'i1',
            scheduledOn: '2026-11-01',
            status: 'locked',
            batteryId: null,
          },
          7,
        ),
      ],
      '7',
      false,
    );
  });
  afterEach(() => driver.close());

  it('lists the squad’s active athletes with their sport, its open test days and results written offline', async () => {
    expect(await testDayAthletes(store, 'q1')).toEqual([
      expect.objectContaining({ id: 'a1', sportId: HOCKEY }),
    ]);
    expect((await openEvents(store, 'q1')).map((e) => e.id)).toEqual(['ev1']);
    await store.write('result', {
      id: 'r1',
      athleteId: 'a1',
      testCode: 'BROAD_JUMP',
      value: 176,
      measuredOn: TODAY,
    });
    expect(await localResults<LocalResult>(store)).toEqual([
      expect.objectContaining({ id: 'r1', value: 176 }),
    ]);
    expect((await store.counts()).pending).toBe(1);
  });
});
