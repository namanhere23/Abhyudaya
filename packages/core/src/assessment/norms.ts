import type { Direction } from '../scoring/attempts';

/** One row of an LMS norm table: Box-Cox power (L), median (M) and coefficient of variation (S) at an age. */
export interface NormRow {
  testCode: string;
  sex: string;
  age: number;
  l: number;
  m: number;
  s: number;
  n: number;
  provisional: boolean;
}

/** Ages a norm may be read beyond the table's first and last rows (half a year either side). */
const EDGE_YEARS = 0.5;

/** Standard normal cumulative distribution (Abramowitz & Stegun 7.1.26 erf; error < 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** The LMS z-score of a value (Cole's method). */
export function lmsZ(value: number, l: number, m: number, s: number): number {
  if (value <= 0 || m <= 0 || s <= 0) return Number.NaN;
  return Math.abs(l) < 1e-9 ? Math.log(value / m) / s : ((value / m) ** l - 1) / (l * s);
}

/**
 * The norm for a test, sex and decimal age, interpolated linearly between the two nearest ages. Null when the
 * table has no rows for that test and sex, or the age is more than half a year outside the table.
 */
export function normAt(rows: readonly NormRow[], testCode: string, sex: string, age: number): NormRow | null {
  const xs = rows.filter((r) => r.testCode === testCode && r.sex === sex).sort((a, b) => a.age - b.age);
  if (!xs.length) return null;
  const first = xs[0]!;
  const last = xs[xs.length - 1]!;
  if (age < first.age - EDGE_YEARS || age > last.age + EDGE_YEARS) return null;
  if (age <= first.age) return first;
  if (age >= last.age) return last;
  const hi = xs.findIndex((r) => r.age >= age);
  const b = xs[hi]!;
  const a = xs[hi - 1]!;
  if (b.age === age) return b;
  const f = (age - a.age) / (b.age - a.age);
  const mix = (x: number, y: number) => x + (y - x) * f;
  return {
    testCode,
    sex,
    age,
    l: mix(a.l, b.l),
    m: mix(a.m, b.m),
    s: mix(a.s, b.s),
    n: Math.min(a.n, b.n),
    provisional: a.provisional || b.provisional,
  };
}

/**
 * Percentile (0–100) of a value against a norm. For tests where lower is better (timed runs) the scale is
 * turned round, so a higher percentile always means a better performance.
 */
export function percentileOf(norm: Pick<NormRow, 'l' | 'm' | 's'>, value: number, direction: Direction) {
  const z = lmsZ(value, norm.l, norm.m, norm.s);
  if (!Number.isFinite(z)) return null;
  const p = normalCdf(direction === 'lower' ? -z : z) * 100;
  return Math.round(p * 10) / 10;
}
