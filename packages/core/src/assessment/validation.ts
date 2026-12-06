import type { MeasurementMethod } from '../codes';
import { plausibilityBand, type Direction, type PlausibilityBandInput } from '../scoring/attempts';
import { normAt, percentileOf, type NormRow } from './norms';

/**
 * Hand-timed results are corrected to the electronic-timing scale before they are compared or scored
 * (FR-ASM-03): a stopwatch starts late, so hand times read fast. The seconds to add per test come from
 * config `assessment.hand_timing_adjustment_s`; other methods and tests are unchanged.
 */
export function adjustForMethod(
  value: number,
  method: MeasurementMethod,
  testCode: string,
  handTiming: Readonly<Record<string, number>>,
  decimals = 2,
): number {
  if (method !== 'hand_timed') return value;
  const add = handTiming[testCode];
  if (add === undefined) return value;
  const f = 10 ** decimals;
  return Math.round((value + add) * f) / f;
}

export interface FeedbackTest {
  testCode: string;
  direction: Direction;
  decimals: number;
  typicalError: number;
  plausibility: PlausibilityBandInput[];
}

export interface FeedbackSettings {
  /** Config `assessment.outlier_typical_errors`: a change larger than this many typical errors needs a re-check. */
  outlierTypicalErrors: number;
  /** Config `assessment.exceptional_percentile`. */
  exceptionalPercentile: number;
  /** Config `assessment.hand_timing_adjustment_s`. */
  handTiming: Readonly<Record<string, number>>;
  /** Config `assessment.exceptional_values`: a value at or past this is exceptional whatever the norms say. */
  exceptionalValues?: Readonly<Record<string, number>>;
}

export interface ResultFeedback {
  /** The value on the electronic-timing scale (equal to the value unless hand-timed). */
  adjustedValue: number;
  band: { min: number; max: number } | null;
  /** Outside the plausible range for the athlete's age and sex: blocked until the tester confirms. */
  implausible: boolean;
  /** Change from the athlete's last result of this test, in the test's unit (better is positive). */
  change: number | null;
  /** That change in typical errors. */
  changeTypicalErrors: number | null;
  /** The change is larger than the configured number of typical errors: re-check before saving. */
  bigChange: boolean;
  percentile: number | null;
  provisionalNorm: boolean;
  /** Above the exceptional percentile or past the configured value: held for evidence and verification. */
  exceptional: boolean;
  needsConfirmation: boolean;
}

/**
 * Instant feedback on one result (FR-ASM-04, FR-ASM-05), the same on the phone (offline, from cached norms)
 * and on the server. `previous` is the athlete's last valid result of the same test, already adjusted.
 */
export function resultFeedback(input: {
  test: FeedbackTest;
  value: number;
  method: MeasurementMethod;
  age: number;
  sex: string;
  previous: number | null;
  norms: readonly NormRow[];
  settings: FeedbackSettings;
}): ResultFeedback {
  const { test, value, settings } = input;
  const adjustedValue = adjustForMethod(
    value,
    input.method,
    test.testCode,
    settings.handTiming,
    test.decimals,
  );
  const found = plausibilityBand(test.plausibility, input.sex, input.age);
  const band = found ? { min: found.min, max: found.max } : null;
  const implausible = !!band && (value < band.min || value > band.max);

  const sign = test.direction === 'lower' ? -1 : 1;
  const change =
    input.previous === null ? null : round((adjustedValue - input.previous) * sign, test.decimals);
  const changeTypicalErrors =
    change === null || test.typicalError <= 0 ? null : round(change / test.typicalError, 1);
  const bigChange =
    changeTypicalErrors !== null && Math.abs(changeTypicalErrors) > settings.outlierTypicalErrors;

  const norm = normAt(input.norms, test.testCode, input.sex, input.age);
  const percentile = norm ? percentileOf(norm, adjustedValue, test.direction) : null;
  const threshold = settings.exceptionalValues?.[test.testCode];
  const pastThreshold =
    threshold !== undefined &&
    (test.direction === 'lower' ? adjustedValue <= threshold : adjustedValue >= threshold);
  const exceptional =
    !implausible && ((percentile !== null && percentile > settings.exceptionalPercentile) || pastThreshold);

  return {
    adjustedValue,
    band,
    implausible,
    change,
    changeTypicalErrors,
    bigChange,
    percentile,
    provisionalNorm: norm?.provisional ?? false,
    exceptional,
    needsConfirmation: implausible || bigChange,
  };
}

const round = (v: number, decimals: number) => {
  const f = 10 ** Math.max(0, decimals);
  return Math.round(v * f) / f;
};

/**
 * Whether a result may feed anything that selects athletes (talent signals, nominations): an exceptional
 * result counts only once the district has verified it (FR-ASM-07).
 */
export const usableForSelection = (r: { exceptional: boolean; verification: string; status: string }) =>
  r.status === 'valid' && (!r.exceptional || r.verification === 'verified');
