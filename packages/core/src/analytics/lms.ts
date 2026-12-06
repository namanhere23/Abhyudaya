import { lmsZ, normalCdf, normAt, type NormRow } from '../assessment/norms';
import type { Direction } from '../scoring/attempts';

/**
 * Norm-referenced scores (PRD §15.2). The z-score has its sign turned round for tests where lower is
 * better, so a higher z (and percentile) always means a better performance.
 */
export function zScore(
  norm: Pick<NormRow, 'l' | 'm' | 's'>,
  value: number,
  direction: Direction,
): number | null {
  const z = lmsZ(value, norm.l, norm.m, norm.s);
  if (!Number.isFinite(z)) return null;
  return direction === 'lower' ? -z : z;
}

/** The measured value at an oriented z-score (the inverse of `zScore`), e.g. the 90th-percentile benchmark. */
export function valueAtZ(
  norm: Pick<NormRow, 'l' | 'm' | 's'>,
  z: number,
  direction: Direction,
): number | null {
  const raw = direction === 'lower' ? -z : z;
  const { l, m, s } = norm;
  if (Math.abs(l) < 1e-9) return m * Math.exp(s * raw);
  const base = 1 + l * s * raw;
  if (base <= 0) return null;
  return m * base ** (1 / l);
}

/** Inverse standard normal (Acklam's rational approximation, relative error < 1.2e-9). */
export function normalQuantileOf(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716,
    2.506628277459239,
  ];
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155211639,
  ];
  const c = [
    -0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968,
    2.938163982698783,
  ];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
      ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1)
    );
  }
  if (p > 1 - lo) return -normalQuantileOf(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) /
    (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1)
  );
}

export interface Normed {
  z: number;
  percentile: number;
  provisional: boolean;
}

/**
 * A result's z-score and percentile for the athlete's age and sex, from the shipped norm rows: the one
 * function both the device and the server call (FR-ANL-01). Null outside the table's age range.
 */
export function normResult(
  rows: readonly NormRow[],
  testCode: string,
  sex: string,
  age: number,
  value: number,
  direction: Direction,
): Normed | null {
  const norm = normAt(rows, testCode, sex, age);
  if (!norm) return null;
  const z = zScore(norm, value, direction);
  if (z === null) return null;
  return { z: round(z, 4), percentile: round(normalCdf(z) * 100, 1), provisional: norm.provisional };
}

/* ------------------------------- fitting ------------------------------- */

export interface LmsFit {
  l: number;
  m: number;
  s: number;
  n: number;
}

/**
 * LMS parameters for one band of values: L by profile likelihood over a grid of Box-Cox powers, then M and
 * S from the mean and spread of the transformed values (Cole and Green, 1992). With any value at or below
 * zero the band is treated as normal (L = 1). Null below three values.
 */
export function fitLms(values: readonly number[], lGrid: readonly number[] = L_GRID): LmsFit | null {
  const xs = values.filter((v) => Number.isFinite(v));
  const n = xs.length;
  if (n < 3) return null;
  const positive = xs.every((v) => v > 0);
  const sumLog = positive ? xs.reduce((a, v) => a + Math.log(v), 0) : 0;
  let best: { l: number; mu: number; sd: number; ll: number } | null = null;
  for (const l of positive ? lGrid : [1]) {
    const ys = xs.map((v) => (Math.abs(l) < 1e-9 ? Math.log(v) : (v ** l - 1) / l));
    const mu = ys.reduce((a, y) => a + y, 0) / n;
    const variance = ys.reduce((a, y) => a + (y - mu) ** 2, 0) / n;
    if (variance <= 0) continue;
    const ll = -(n / 2) * Math.log(variance) + (l - 1) * sumLog;
    if (!best || ll > best.ll) best = { l, mu, sd: Math.sqrt(variance), ll };
  }
  if (!best) return null;
  const { l, mu, sd } = best;
  if (Math.abs(l) < 1e-9) return { l: 0, m: Math.exp(mu), s: sd, n };
  const base = 1 + l * mu;
  if (base <= 0) return null;
  return { l, m: base ** (1 / l), s: sd / base, n };
}

const L_GRID = Array.from({ length: 81 }, (_, i) => round(-2 + i * 0.05, 2));

export interface NormSample {
  testCode: string;
  sex: string;
  age: number;
  /** On the electronic-timing scale. */
  value: number;
}

export interface FitOptions {
  /** Below this many athletes in an age-year band the row is provisional (config `analytics.norms.min_n_final`). */
  minNFinal: number;
  /** Fewer values than this in the pooled window and no row is fitted for that age. */
  minNFit?: number;
  /** Half-width in years of the pooling window around each age (smooths the curves). */
  window?: number;
}

/**
 * Fits norm rows for every test and sex from results: one row per whole year of age (at the year's middle),
 * from the values within ±`window` years, then a three-point moving average so L, M and S change smoothly
 * with age. `n` is the number of distinct athletes in the year band itself; below `minNFinal` the row is
 * provisional and every percentile read from it says so (PRD §15.2 cold start).
 */
export function fitNorms(
  samples: readonly (NormSample & { athleteId: string })[],
  opts: FitOptions,
): NormRow[] {
  const window = opts.window ?? 1;
  const minNFit = opts.minNFit ?? 12;
  const groups = new Map<string, (NormSample & { athleteId: string })[]>();
  for (const x of samples) {
    if (!Number.isFinite(x.value) || !Number.isFinite(x.age)) continue;
    const key = `${x.testCode}|${x.sex}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(x);
  }
  const out: NormRow[] = [];
  for (const [key, xs] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const [testCode, sex] = key.split('|') as [string, string];
    const lo = Math.floor(Math.min(...xs.map((x) => x.age)));
    const hi = Math.floor(Math.max(...xs.map((x) => x.age)));
    const raw: NormRow[] = [];
    for (let year = lo; year <= hi; year++) {
      const mid = year + 0.5;
      const pooled = xs.filter((x) => Math.abs(x.age - mid) <= 0.5 + window);
      const fit = fitLms(pooled.map((x) => x.value));
      if (!fit || pooled.length < minNFit) continue;
      const inBand = new Set(xs.filter((x) => x.age >= year && x.age < year + 1).map((x) => x.athleteId))
        .size;
      raw.push({
        testCode,
        sex,
        age: mid,
        l: fit.l,
        m: fit.m,
        s: fit.s,
        n: inBand,
        provisional: inBand < opts.minNFinal,
      });
    }
    raw.forEach((r, i) => {
      const near = raw.slice(Math.max(0, i - 1), i + 2).filter((x) => Math.abs(x.age - r.age) <= 1);
      const mean = (k: 'l' | 'm' | 's') => near.reduce((a, x) => a + x[k], 0) / near.length;
      out.push({ ...r, l: round(mean('l'), 4), m: round(mean('m'), 4), s: round(mean('s'), 5) });
    });
  }
  return out;
}

function round(v: number, d: number) {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}
