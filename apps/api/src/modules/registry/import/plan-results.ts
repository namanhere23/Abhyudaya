import { and, asc, inArray, sql } from 'drizzle-orm';
import {
  daysBetween,
  decimalAge,
  istToday,
  MEASUREMENT_METHODS,
  plausibilityBand,
  scoreAttempts,
  uuidv7,
  type ConsentPurpose,
  type MeasurementMethod,
  type PlausibilityBandInput,
} from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { AssessmentService } from '../../assessment/service';
import type { ConfigService } from '../../config/service';
import type { PolicyService } from '../../../policy/service';
import type { AuthUser } from '../../../policy/types';
import { parseDate, parseList, RowReader, type CellError, type Parsed, type Row } from './cells';
import type { RowPlan } from './plan';

const STATUSES = ['valid', 'absent', 'injured', 'invalid'] as const;
type Status = (typeof STATUSES)[number];

export interface ResultsPlanDeps {
  user: AuthUser;
  policy: PolicyService;
  config: ConfigService;
  assessment: AssessmentService;
  isDemo: boolean;
}

interface Version {
  id: string;
  testCode: string;
  validFrom: string;
  attempts: number;
  scoringRule: 'best' | 'mean' | 'last';
  direction: 'higher' | 'lower';
  decimals: number;
  unit: string;
  methods: MeasurementMethod[];
  plausibility: PlausibilityBandInput[];
}

/** "12.4; 12.1" or one value → numbers. */
const parseAttempts = (v: string): Parsed<number[]> => {
  const xs = parseList(v).map((x) => Number(x));
  return xs.length && xs.every((x) => Number.isFinite(x))
    ? { ok: true, value: xs }
    : { ok: false, code: 'invalid_attempts' };
};
const choice =
  <T extends string>(options: readonly T[]) =>
  (v: string): Parsed<T> => {
    const t = v.trim().toLowerCase() as T;
    return options.includes(t)
      ? { ok: true, value: t }
      : { ok: false, code: 'invalid_choice', params: { options: options.join(', ') } };
  };

/** The version of a test in force on a day: the latest valid from on or before it, else the first one. */
export function versionOn(versions: readonly Version[], day: string): Version | undefined {
  let best: Version | undefined;
  for (const v of versions) if (v.validFrom <= day && (!best || v.validFrom > best.validFrom)) best = v;
  return best ?? [...versions].sort((a, b) => a.validFrom.localeCompare(b.validFrom))[0];
}

/**
 * Historical test results (FR-REG-09, legacy migration PRD §16.6). Every row is checked the way the test
 * day checks a new entry, except that a big change from the previous result is not a stop: old files are
 * reviewed in the dry run. Results are written through the assessment service, marked as legacy.
 */
export async function planResults(
  rows: Row[],
  d: ResultsPlanDeps,
  ex: DbOrTx,
): Promise<{ plans: RowPlan[]; errors: CellError[] }> {
  const errors: CellError[] = [];
  const plans: RowPlan[] = [];

  const ids = [...new Set(rows.map((r) => r.get('athlete_id').trim().toUpperCase()).filter(Boolean))];
  const filter = await d.policy.athleteFilter(d.user, 'results.enter', ex);
  const athletes = new Map<string, { id: string; dob: string; sex: string; purposes: ConsentPurpose[] }>();
  if (ids.length) {
    const found = await ex
      .select({
        id: s.athletes.id,
        humanId: s.athletes.humanId,
        dob: s.athletes.dateOfBirth,
        sex: s.athletes.sex,
        purposes: s.athletes.consentPurposes,
      })
      .from(s.athletes)
      .where(
        and(filter, inArray(sql`upper(${s.athletes.humanId})`, ids), sql`${s.athletes.status} <> 'merged'`),
      );
    for (const a of found) athletes.set(a.humanId.toUpperCase(), a);
  }

  const versionRows = (await ex
    .select({
      id: s.testVersions.id,
      testCode: s.testVersions.testCode,
      validFrom: s.testVersions.validFrom,
      attempts: s.testVersions.attempts,
      scoringRule: s.testVersions.scoringRule,
      direction: s.testVersions.direction,
      decimals: s.testVersions.decimals,
      unit: s.testVersions.unit,
      methods: s.testVersions.methods,
      plausibility: s.testVersions.plausibility,
    })
    .from(s.testVersions)
    .orderBy(asc(s.testVersions.validFrom))) as Version[];
  const versions = new Map<string, Version[]>();
  for (const v of versionRows)
    versions.set(v.testCode.toUpperCase(), [...(versions.get(v.testCode.toUpperCase()) ?? []), v]);

  // Consent: results need the purpose configured for result capture, unless the Directorate set another basis.
  const purposeFor = await d.config.get<Record<string, ConsentPurpose>>('consent.capture_purposes', ex);
  const legalBasis = await d.config.get<ConsentPurpose[]>('consent.legal_basis_purposes', ex);
  const needed = purposeFor.result;
  const consented = (purposes: readonly ConsentPurpose[]) =>
    !needed || legalBasis.includes(needed) || purposes.includes(needed);

  // Results already stored for these athletes: re-importing the same file must not double them.
  const seen = new Set<string>();
  const athleteIds = [...athletes.values()].map((a) => a.id);
  if (athleteIds.length) {
    const existing = await ex
      .select({
        athleteId: s.results.athleteId,
        testCode: s.results.testCode,
        on: s.results.measuredOn,
        value: s.results.value,
        status: s.results.status,
      })
      .from(s.results)
      .where(and(inArray(s.results.athleteId, athleteIds), sql`not ${s.results.superseded}`));
    for (const e of existing)
      seen.add(`${e.athleteId}|${e.testCode.toUpperCase()}|${e.on}|${e.status}|${e.value ?? ''}`);
  }

  const today = istToday();
  for (const r of rows) {
    const rd = new RowReader(r);
    const humanId = rd.text('athlete_id', { required: true });
    const athlete = humanId ? athletes.get(humanId.toUpperCase()) : undefined;
    if (humanId && !athlete) rd.fail('athlete_id', 'unknown_athlete', { value: humanId });
    else if (athlete && !consented(athlete.purposes)) rd.fail('athlete_id', 'no_consent');

    const testCode = rd.text('test_code', { required: true });
    const testVersions = testCode ? versions.get(testCode.toUpperCase()) : undefined;
    if (testCode && !testVersions) rd.fail('test_code', 'unknown_test', { value: testCode });

    const measuredOn = rd.parse('measured_on', parseDate, { required: true });
    if (measuredOn && daysBetween(today, measuredOn) > 0) rd.fail('measured_on', 'future_date');

    const status = (rd.parse('status', choice(STATUSES)) ?? 'valid') as Status;
    const statusReason = rd.text('status_reason', { max: 500 });
    if (status === 'injured' || status === 'invalid') if (!statusReason) rd.fail('status_reason', 'required');
    const attempts = rd.parse('attempts', parseAttempts, { required: status === 'valid' }) ?? [];
    const method = rd.parse('method', choice(MEASUREMENT_METHODS)) ?? 'manual';

    const test = testVersions && measuredOn ? versionOn(testVersions, measuredOn) : undefined;
    let value: number | null = null;
    if (test && status === 'valid' && attempts.length) {
      if (!test.methods.includes(method))
        rd.fail('method', 'method_not_allowed', { options: test.methods.join(', ') });
      if (attempts.length > test.attempts) rd.fail('attempts', 'too_many_attempts', { max: test.attempts });
      value = scoreAttempts(attempts, test.scoringRule, test.direction, test.decimals);
      if (athlete && value !== null && measuredOn) {
        const band = plausibilityBand(test.plausibility, athlete.sex, decimalAge(athlete.dob, measuredOn));
        if (band && (value < band.min || value > band.max))
          rd.fail('attempts', 'implausible', { value, unit: test.unit, min: band.min, max: band.max });
      }
    }
    if (athlete && test && measuredOn) {
      const key = `${athlete.id}|${test.testCode.toUpperCase()}|${measuredOn}|${status}|${value ?? ''}`;
      if (seen.has(key)) rd.fail('test_code', 'duplicate_result');
      seen.add(key);
    }

    if (!rd.errors.length) {
      const payload = {
        id: uuidv7(),
        athleteId: athlete!.id,
        testVersionId: test!.id,
        eventId: null,
        attempts: status === 'valid' ? attempts : [],
        method,
        measuredOn: measuredOn!,
        status,
        statusReason: statusReason ?? null,
        supersedesId: null,
        confirmedOutlier: false,
      };
      plans.push({
        row: r.row,
        apply: async (tx) => {
          const { row } = await d.assessment.recordResult(
            payload,
            { user: d.user, tx, isDemo: d.isDemo },
            { legacy: true },
          );
          return { id: row.id };
        },
      });
    }
    errors.push(...rd.errors);
  }
  return { plans, errors };
}
