import {
  adjustForMethod,
  allowsPurpose,
  decimalAge,
  resolveBattery,
  resultFeedback,
  scoreAttempts,
  type FeedbackSettings,
  type MeasurementMethod,
  type ReferenceBattery,
  type ReferenceTest,
  type ResultFeedback,
  type ResultPayload,
  type SyncReferencePack,
} from '@khel/core';

/** A result row as pulled to the phone (or written on it and not yet synced). */
export interface LocalResult {
  id: string;
  athleteId: string;
  testCode?: string;
  testVersionId: string;
  eventId?: string | null;
  value?: number | null;
  attempts?: number[];
  method: MeasurementMethod;
  measuredOn: string;
  status: string;
  superseded?: boolean;
  supersedesId?: string | null;
  exceptional?: boolean;
  verification?: string;
}

export interface TestDayAthlete {
  id: string;
  sex: string;
  dateOfBirth: string;
  consentPurposes?: string[];
  /** The sport of the athlete's enrolment in this squad (picks a sport battery). */
  sportId?: string | null;
}

/** The feedback settings the server sends in the reference pack (config, never constants in the app). */
export function feedbackSettings(reference: SyncReferencePack | null): FeedbackSettings | null {
  const s = reference?.settings;
  if (!s) return null;
  const outlier = s['assessment.outlier_typical_errors'];
  const percentile = s['assessment.exceptional_percentile'];
  if (typeof outlier !== 'number' || typeof percentile !== 'number') return null;
  return {
    outlierTypicalErrors: outlier,
    exceptionalPercentile: percentile,
    handTiming: (s['assessment.hand_timing_adjustment_s'] as Record<string, number> | undefined) ?? {},
    exceptionalValues: (s['assessment.exceptional_values'] as Record<string, number> | undefined) ?? {},
  };
}

/** The athlete's battery: the test day's fixed battery, or the one for their age, sex and sport. */
export function batteryFor(
  batteries: readonly ReferenceBattery[],
  athlete: TestDayAthlete,
  today: string,
  fixedBatteryId?: string | null,
): ReferenceBattery | null {
  if (fixedBatteryId) return batteries.find((b) => b.id === fixedBatteryId) ?? null;
  return resolveBattery(batteries, {
    age: decimalAge(athlete.dateOfBirth, today),
    sex: athlete.sex,
    sportId: athlete.sportId ?? null,
  });
}

/** Tests anyone in the squad takes, in library order. */
export function testsForSquad(
  reference: SyncReferencePack,
  athletes: readonly TestDayAthlete[],
  today: string,
  fixedBatteryId?: string | null,
): ReferenceTest[] {
  const codes = new Set<string>();
  for (const a of athletes)
    for (const c of batteryFor(reference.batteries, a, today, fixedBatteryId)?.tests ?? []) codes.add(c);
  return reference.tests.filter((t) => codes.has(t.testCode)).sort((a, b) => a.sortOrder - b.sortOrder);
}

const codeOf = (r: LocalResult, tests: readonly ReferenceTest[]) =>
  r.testCode ?? tests.find((t) => t.id === r.testVersionId)?.testCode;

/** The athlete's current (not corrected) result of a test on a date, if any. */
export function resultOn(
  results: readonly LocalResult[],
  tests: readonly ReferenceTest[],
  athleteId: string,
  testCode: string,
  date: string,
): LocalResult | undefined {
  const replaced = new Set(results.map((r) => r.supersedesId).filter(Boolean));
  return results
    .filter(
      (r) =>
        r.athleteId === athleteId &&
        r.measuredOn === date &&
        !r.superseded &&
        !replaced.has(r.id) &&
        codeOf(r, tests) === testCode,
    )
    .sort((a, b) => b.id.localeCompare(a.id))[0];
}

/**
 * The last valid result of a test before `date`, on the electronic-timing scale, for the change shown in
 * feedback. Results written on the phone and still unsynced count too.
 */
export function previousValue(
  results: readonly LocalResult[],
  tests: readonly ReferenceTest[],
  athleteId: string,
  testCode: string,
  date: string,
  handTiming: Readonly<Record<string, number>>,
): number | null {
  const replaced = new Set(results.map((r) => r.supersedesId).filter(Boolean));
  const test = tests.find((t) => t.testCode === testCode);
  const last = results
    .filter(
      (r) =>
        r.athleteId === athleteId &&
        r.status === 'valid' &&
        typeof r.value === 'number' &&
        r.measuredOn < date &&
        !r.superseded &&
        !replaced.has(r.id) &&
        codeOf(r, tests) === testCode,
    )
    .sort((a, b) => b.measuredOn.localeCompare(a.measuredOn) || b.id.localeCompare(a.id))[0];
  if (!last || typeof last.value !== 'number') return null;
  return adjustForMethod(last.value, last.method, testCode, handTiming, test?.decimals ?? 2);
}

/**
 * The athlete's best valid result of a test before `date` (lowest for "lower is better" tests), on the
 * electronic-timing scale. Null for a first test. Used only to celebrate a personal best on the phone.
 */
export function bestValue(
  results: readonly LocalResult[],
  tests: readonly ReferenceTest[],
  athleteId: string,
  testCode: string,
  date: string,
  handTiming: Readonly<Record<string, number>>,
): number | null {
  const replaced = new Set(results.map((r) => r.supersedesId).filter(Boolean));
  const test = tests.find((t) => t.testCode === testCode);
  const values = results
    .filter(
      (r) =>
        r.athleteId === athleteId &&
        r.status === 'valid' &&
        typeof r.value === 'number' &&
        r.measuredOn < date &&
        !r.superseded &&
        !replaced.has(r.id) &&
        codeOf(r, tests) === testCode,
    )
    .map((r) => adjustForMethod(r.value as number, r.method, testCode, handTiming, test?.decimals ?? 2));
  if (!values.length) return null;
  return test?.direction === 'lower' ? Math.min(...values) : Math.max(...values);
}

/** A new value beats the previous best (a first-ever result is not a personal best: there is nothing to beat). */
export function isPersonalBest(value: number, best: number | null, direction: 'higher' | 'lower'): boolean {
  if (best === null) return false;
  return direction === 'lower' ? value < best : value > best;
}

/** Testing needs the athlete's development-monitoring consent (the server refuses otherwise). */
export const canTest = (a: TestDayAthlete) => allowsPurpose(a.consentPurposes);

/** The counted value and instant feedback for typed attempts, exactly as the server will compute them. */
export function instantFeedback(input: {
  test: ReferenceTest;
  attempts: number[];
  method: MeasurementMethod;
  athlete: TestDayAthlete;
  today: string;
  previous: number | null;
  reference: SyncReferencePack;
  settings: FeedbackSettings;
}): { value: number | null; feedback: ResultFeedback | null } {
  const { test } = input;
  const value = scoreAttempts(input.attempts, test.scoringRule, test.direction, test.decimals);
  if (value === null) return { value, feedback: null };
  const feedback = resultFeedback({
    test,
    value,
    method: input.method,
    age: decimalAge(input.athlete.dateOfBirth, input.today),
    sex: input.athlete.sex,
    previous: input.previous,
    norms: input.reference.norms,
    settings: input.settings,
  });
  return { value, feedback };
}

/** Parses typed attempt boxes ("7.9", "", "8.1") into numbers, ignoring empty or invalid boxes. */
export const parseAttempts = (typed: readonly string[]): number[] =>
  typed
    .map((v) => v.trim().replace(',', '.'))
    .filter((v) => v !== '')
    .map(Number)
    .filter((v) => Number.isFinite(v));

/** The payload written to the outbox (validated again by the server). */
export function resultPayload(p: {
  id: string;
  athleteId: string;
  test: ReferenceTest;
  eventId: string | null;
  attempts: number[];
  method: MeasurementMethod;
  measuredOn: string;
  status: ResultPayload['status'];
  statusReason: string | null;
  supersedesId: string | null;
  confirmedOutlier: boolean;
}): ResultPayload & { testCode: string; value: number | null } {
  const valid = p.status === 'valid';
  return {
    id: p.id,
    athleteId: p.athleteId,
    testVersionId: p.test.id,
    eventId: p.eventId,
    attempts: valid ? p.attempts : [],
    method: p.method,
    measuredOn: p.measuredOn,
    status: p.status,
    statusReason: p.statusReason,
    supersedesId: p.supersedesId,
    confirmedOutlier: valid && p.confirmedOutlier,
    // Local-only fields so the phone shows the result before it syncs (the server ignores them).
    testCode: p.test.testCode,
    value: valid ? scoreAttempts(p.attempts, p.test.scoringRule, p.test.direction, p.test.decimals) : null,
  };
}
