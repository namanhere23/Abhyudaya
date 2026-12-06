import type { Direction } from '../scoring/attempts';

/**
 * Conditional progress (PRD §15.3, Cole 1995): how far the second z-score is from what the first predicts,
 * given the correlation r between z-scores over the interval. About standard normal for typical progress.
 */
export function conditionalProgress(z1: number, z2: number, r: number): number {
  if (!(r > -1 && r < 1)) throw new RangeError('r must be between -1 and 1');
  return (z2 - r * z1) / Math.sqrt(1 - r * r);
}

/**
 * Reliable Change Index (Jacobson and Truax 1991) with the SEM taken as the test's typical error (Hopkins
 * 2000). Oriented so a positive RCI is an improvement, also for timed tests.
 */
export function reliableChange(x1: number, x2: number, typicalError: number, direction: Direction): number {
  if (!(typicalError > 0)) throw new RangeError('typical error must be positive');
  const sign = direction === 'lower' ? -1 : 1;
  return ((x2 - x1) * sign) / (Math.SQRT2 * typicalError);
}

/** The correlation used for a test (config `analytics.progress.r`: a default and per-test overrides). */
export function correlationFor(
  config: { default: number; byTest?: Record<string, number> },
  testCode: string,
) {
  return config.byTest?.[testCode] ?? config.default;
}

export interface Composite {
  c: number;
  /** Standard error of the weighted mean of unit-variance c values: √Σw², over the re-normalised weights. */
  se: number;
  /** The weights actually used (re-normalised over the goal tests measured). */
  weights: Record<string, number>;
}

/**
 * Composite progress: the weighted mean of c across the sport's goal tests (weights from the technical
 * committee), re-normalised over the tests with a c this cycle. Null when no goal test has one.
 */
export function compositeProgress(
  cByTest: Readonly<Record<string, number>>,
  weights: Readonly<Record<string, number>>,
): Composite | null {
  const used = Object.entries(weights).filter(([t, w]) => w > 0 && Number.isFinite(cByTest[t]));
  const total = used.reduce((a, [, w]) => a + w, 0);
  if (!used.length || total <= 0) return null;
  const norm = Object.fromEntries(used.map(([t, w]) => [t, w / total]));
  const c = used.reduce((a, [t]) => a + norm[t]! * cByTest[t]!, 0);
  const se = Math.sqrt(used.reduce((a, [t]) => a + norm[t]! ** 2, 0));
  return { c: round(c, 3), se: round(se, 3), weights: roundAll(norm) };
}

/** The sport's goal-test weights (config `analytics.composite_weights`), else the default set. */
export function goalWeights(
  config: Readonly<Record<string, Record<string, number>>>,
  sportCode: string | null | undefined,
): Record<string, number> {
  return (sportCode && config[sportCode]) || config.default || {};
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
const roundAll = (o: Record<string, number>) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v, 4)]));
