/**
 * Data-quality statistics (PRD §15.10, FR-ANL-05): digit preference, identical-value patterns, implausible
 * improvement and the Institution Data Quality Score.
 */

/** Natural log of the gamma function (Lanczos, g = 7). */
export function logGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const y = x - 1;
  let a = c[0]!;
  const t = y + 7.5;
  for (let i = 1; i < 9; i++) a += c[i]! / (y + i);
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularised upper incomplete gamma Q(a, x), by series below a + 1 and continued fraction above. */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const lg = logGamma(a);
  if (x < a + 1) {
    let sum = 1 / a;
    let term = sum;
    for (let n = 1; n < 500; n++) {
      term *= x / (a + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-14) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - lg);
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - lg) * h;
}

/** Upper-tail p-value of a chi-square statistic with `df` degrees of freedom. */
export const chiSquarePValue = (stat: number, df: number): number => gammaQ(df / 2, stat / 2);

export interface DigitPreference {
  n: number;
  counts: number[];
  chiSquare: number;
  pValue: number;
}

/**
 * Digit preference: a chi-square test of the final recorded digit against a uniform spread (testers who
 * round to 0 or 5). `decimals` is the test's recorded precision. Null below `minN` values (5 per digit).
 */
export function digitPreference(
  values: readonly number[],
  decimals: number,
  minN = 50,
): DigitPreference | null {
  const f = 10 ** Math.max(0, decimals);
  const digits = values.filter((v) => Number.isFinite(v)).map((v) => Math.abs(Math.round(v * f)) % 10);
  const n = digits.length;
  if (n < minN) return null;
  const counts = Array.from({ length: 10 }, (_, d) => digits.filter((x) => x === d).length);
  const expected = n / 10;
  const chiSquare = counts.reduce((a, o) => a + (o - expected) ** 2 / expected, 0);
  return { n, counts, chiSquare: Math.round(chiSquare * 100) / 100, pValue: chiSquarePValue(chiSquare, 9) };
}

/** The largest share of athletes with exactly the same value (identical-value patterns across athletes). */
export function identicalShare(values: readonly number[]): { share: number; value: number | null } {
  if (!values.length) return { share: 0, value: null };
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: [number, number] = [values[0]!, 0];
  for (const e of counts) if (e[1] > best[1]) best = e;
  return { share: best[1] / values.length, value: best[0] };
}

export interface DqWeights {
  completeness: number;
  timeliness: number;
  validity: number;
  verification: number;
}

/** The Institution Data Quality Score (0–100): weighted shares, weights from config (30/25/25/20). */
export function dqScore(
  shares: Readonly<Record<keyof DqWeights, number>>,
  weights: DqWeights,
): { score: number; components: Record<keyof DqWeights, number> } {
  const keys = ['completeness', 'timeliness', 'validity', 'verification'] as const;
  const total = keys.reduce((a, k) => a + weights[k], 0);
  const clamp = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
  const components = Object.fromEntries(
    keys.map((k) => [k, Math.round(clamp(shares[k]) * 1000) / 10]),
  ) as Record<keyof DqWeights, number>;
  const score = keys.reduce((a, k) => a + clamp(shares[k]) * weights[k], 0) / total;
  return { score: Math.round(score * 1000) / 10, components };
}
