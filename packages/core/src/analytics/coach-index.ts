import { normalCdf } from '../assessment/norms';
import { normalQuantileOf } from './lms';

/**
 * Coach development analytics (PRD §15.8, FR-ANL-07, FR-ANL-11, FR-COA-05, FR-COA-08).
 *
 * Pure functions: the server runs them per review period, and the numbers are reproducible from the
 * inputs stored with each summary.
 */

export type CoachCategory = 'above' | 'as_expected' | 'below' | 'insufficient';

/** Two-sided normal multiplier for a central interval (0.8 → 1.2816). */
export const intervalZ = (interval: number) => normalQuantileOf((1 + interval) / 2);

/* ------------------------------ descriptive summary ------------------------------ */

export interface ExposedProgress {
  /** The athlete's mean composite conditional progress while under this coach. */
  c: number;
  /** Months the athlete trained under this coach in the review window. */
  exposureMonths: number;
}

export interface DescriptiveSummary {
  n: number;
  estimate: number | null;
  lower: number | null;
  upper: number | null;
  exposureMonths: number;
}

/**
 * Exposure-weighted mean composite c of a coach's athletes with a central interval (FR-ANL-07). The
 * standard error uses the weighted variance and Kish's effective sample size, so a few long-exposure
 * athletes do not look like a large squad.
 */
export function descriptiveSummary(rows: readonly ExposedProgress[], interval: number): DescriptiveSummary {
  const used = rows.filter((r) => Number.isFinite(r.c) && r.exposureMonths > 0);
  const n = used.length;
  const exposure = used.reduce((a, r) => a + r.exposureMonths, 0);
  if (!n) return { n: 0, estimate: null, lower: null, upper: null, exposureMonths: 0 };
  const w = used.map((r) => r.exposureMonths);
  const sw = exposure;
  const mean = used.reduce((a, r, i) => a + w[i]! * r.c, 0) / sw;
  if (n < 2) return { n, estimate: mean, lower: null, upper: null, exposureMonths: exposure / n };
  const variance = (used.reduce((a, r, i) => a + w[i]! * (r.c - mean) ** 2, 0) / sw) * (n / (n - 1));
  const effectiveN = sw ** 2 / w.reduce((a, x) => a + x * x, 0);
  const half = intervalZ(interval) * Math.sqrt(variance / effectiveN);
  return { n, estimate: mean, lower: mean - half, upper: mean + half, exposureMonths: exposure / n };
}

/* --------------------------- Coach Development Index --------------------------- */

export interface CoachObservation {
  athleteId: string;
  /** The unit the index is reported for: a coach in one sport. */
  coachKey: string;
  institutionId: string;
  c: number;
  /** Context covariates (PRD §15.8). Missing values are imputed with the column mean. */
  x: Readonly<Record<string, number | null>>;
}

export interface CoachIndexOptions {
  /** Central interval reported, e.g. 0.8. */
  interval: number;
  /** Posterior probability needed for "Above" or "Below" (0.9). */
  probabilityThreshold: number;
  /** Units for which a category may be given (enough athletes and exposure); others are "insufficient". */
  eligible: (coachKey: string) => boolean;
  maxIterations?: number;
  tolerance?: number;
}

export interface CoachEffect {
  coachKey: string;
  n: number;
  /** Posterior mean of the coach effect u_j, in c units. */
  estimate: number;
  sd: number;
  lower: number;
  upper: number;
  /** P(u_j > 0 | data). */
  probabilityAbove: number;
  category: CoachCategory;
  /** The category was "Above" or "Below" but flipped when one athlete was left out, so it is shown as expected. */
  influenceFlipped: boolean;
  /** Mean of the athletes' c after the covariates and the institution effect are taken out (the funnel's y). */
  adjustedMean: number;
}

export interface CoachIndexFit {
  effects: CoachEffect[];
  /** Coefficients on the standardised covariates (intercept first). */
  beta: Record<string, number>;
  covariates: string[];
  tauCoach: number;
  tauInstitution: number;
  sigma: number;
  iterations: number;
  converged: boolean;
}

/** Solve A x = b by Gaussian elimination with partial pivoting (A small and symmetric positive definite). */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    const p = m[col]![col]!;
    if (Math.abs(p) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / p;
      if (f === 0) continue;
      for (let k = col; k <= n; k++) m[r]![k]! -= f * m[col]![k]!;
    }
  }
  return m.map((row, i) => (Math.abs(row[i]!) < 1e-12 ? 0 : row[n]! / row[i]!));
}

/** Standardised design matrix with an intercept; imputes missing values and drops constant columns. */
export function designMatrix(rows: readonly Readonly<Record<string, number | null>>[]) {
  const names = [...new Set(rows.flatMap((r) => Object.keys(r)))].sort();
  const kept: { name: string; mean: number; sd: number }[] = [];
  for (const name of names) {
    const vals = rows
      .map((r) => r[name])
      .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
    if (vals.length < 2) continue;
    const mean = vals.reduce((a, v) => a + v, 0) / vals.length;
    const sd = Math.sqrt(vals.reduce((a, v) => a + (v - mean) ** 2, 0) / vals.length);
    if (sd < 1e-9) continue;
    kept.push({ name, mean, sd });
  }
  const matrix = rows.map((r) => [
    1,
    ...kept.map(({ name, mean, sd }) => {
      const v = r[name];
      return v === null || v === undefined || !Number.isFinite(v) ? 0 : (v - mean) / sd;
    }),
  ]);
  return { matrix, covariates: kept.map((k) => k.name) };
}

const categoryOf = (p: number, threshold: number): CoachCategory =>
  p >= threshold ? 'above' : 1 - p >= threshold ? 'below' : 'as_expected';

/**
 * Coach Development Index (PRD §15.8, Release 2): c_ijk = β0 + βᵀx + u_j + v_k + ε, u_j ~ N(0, τc²),
 * v_k ~ N(0, τi²). Estimated by empirical Bayes: β by least squares given the random effects, the random
 * effects by their posterior means, and the variance components by EM (REML-style: each update counts
 * the posterior variance of the effects, not just their point estimates). Partial pooling pulls coaches
 * with few athletes towards the average. Categories need P(u_j > 0) ≥ threshold (or < 0), and a
 * leave-one-athlete-out check turns a category that flips into "As expected".
 */
export function fitCoachIndex(obs: readonly CoachObservation[], opts: CoachIndexOptions): CoachIndexFit {
  const maxIterations = opts.maxIterations ?? 2000;
  const tolerance = opts.tolerance ?? 1e-6;
  const { matrix: X, covariates } = designMatrix(obs.map((o) => o.x));
  const p = X[0]?.length ?? 1;
  const N = obs.length;
  const y = obs.map((o) => o.c);
  const coachKeys = [...new Set(obs.map((o) => o.coachKey))];
  const instKeys = [...new Set(obs.map((o) => o.institutionId))];
  const ci = obs.map((o) => coachKeys.indexOf(o.coachKey));
  const ii = obs.map((o) => instKeys.indexOf(o.institutionId));
  const nCoach = coachKeys.map((_, j) => ci.filter((x) => x === j).length);
  const nInst = instKeys.map((_, k) => ii.filter((x) => x === k).length);

  const meanY = N ? y.reduce((a, v) => a + v, 0) / N : 0;
  const varY = N > 1 ? y.reduce((a, v) => a + (v - meanY) ** 2, 0) / (N - 1) : 1;
  let sigma2 = Math.max(varY, 1e-6);
  let tauC = sigma2 / 4;
  let tauI = sigma2 / 4;
  const u = coachKeys.map(() => 0);
  const v = instKeys.map(() => 0);
  const Vu = coachKeys.map(() => 0);
  const Vv = instKeys.map(() => 0);
  let beta = new Array<number>(p).fill(0);
  let iterations: number;
  let converged = false;

  // Normal equations X'X are fixed; only the right-hand side changes.
  const XtX = Array.from({ length: p }, (_, a) =>
    Array.from(
      { length: p },
      (_, b) => X.reduce((s, row) => s + row[a]! * row[b]!, 0) + (a === b ? 1e-9 : 0),
    ),
  );

  for (iterations = 1; iterations <= maxIterations && N > 0; iterations++) {
    const before = [sigma2, tauC, tauI];
    const target = y.map((yi, i) => yi - u[ci[i]!]! - v[ii[i]!]!);
    beta = solve(
      XtX,
      Array.from({ length: p }, (_, a) => X.reduce((s, row, i) => s + row[a]! * target[i]!, 0)),
    );
    const fitted = X.map((row) => row.reduce((s, x, a) => s + x * beta[a]!, 0));
    const r = y.map((yi, i) => yi - fitted[i]!);

    const sumC = coachKeys.map(() => 0);
    r.forEach((ri, i) => (sumC[ci[i]!]! += ri - v[ii[i]!]!));
    coachKeys.forEach((_, j) => {
      Vu[j] = 1 / (1 / tauC + nCoach[j]! / sigma2);
      u[j] = (Vu[j]! * sumC[j]!) / sigma2;
    });
    const sumI = instKeys.map(() => 0);
    r.forEach((ri, i) => (sumI[ii[i]!]! += ri - u[ci[i]!]!));
    instKeys.forEach((_, k) => {
      Vv[k] = 1 / (1 / tauI + nInst[k]! / sigma2);
      v[k] = (Vv[k]! * sumI[k]!) / sigma2;
    });

    sigma2 = Math.max(
      r.reduce((s, ri, i) => s + (ri - u[ci[i]!]! - v[ii[i]!]!) ** 2 + Vu[ci[i]!]! + Vv[ii[i]!]!, 0) / N,
      1e-6,
    );
    tauC = Math.max(u.reduce((s, uj, j) => s + uj * uj + Vu[j]!, 0) / coachKeys.length, 1e-6);
    tauI = Math.max(v.reduce((s, vk, k) => s + vk * vk + Vv[k]!, 0) / instKeys.length, 1e-6);
    // Steps measured against the residual variance: near a zero component EM crawls in absolute terms.
    const change = Math.max(...[sigma2, tauC, tauI].map((x, k) => Math.abs(x - before[k]!))) / sigma2;
    if (change < tolerance) {
      converged = true;
      break;
    }
  }

  // Final posterior with the converged components.
  const fitted = X.map((row) => row.reduce((s, x, a) => s + x * beta[a]!, 0));
  const adjusted = y.map((yi, i) => yi - fitted[i]! - v[ii[i]!]!);
  const z = intervalZ(opts.interval);
  const posterior = (sum: number, n: number) => {
    const V = 1 / (1 / tauC + n / sigma2);
    const mean = (V * sum) / sigma2;
    const sd = Math.sqrt(V);
    return { mean, sd, pAbove: normalCdf(mean / sd) };
  };

  const effects: CoachEffect[] = coachKeys.map((key, j) => {
    const mine = adjusted.filter((_, i) => ci[i] === j);
    const sum = mine.reduce((a, x) => a + x, 0);
    const post = posterior(sum, mine.length);
    let category: CoachCategory = opts.eligible(key)
      ? categoryOf(post.pAbove, opts.probabilityThreshold)
      : 'insufficient';
    let influenceFlipped = false;
    if (category === 'above' || category === 'below') {
      // Leave each athlete out in turn (variance components and covariate effects held at the fit).
      influenceFlipped = mine.some((x) => {
        const loo = posterior(sum - x, mine.length - 1);
        return categoryOf(loo.pAbove, opts.probabilityThreshold) !== category;
      });
      if (influenceFlipped) category = 'as_expected';
    }
    return {
      coachKey: key,
      n: mine.length,
      estimate: post.mean,
      sd: post.sd,
      lower: post.mean - z * post.sd,
      upper: post.mean + z * post.sd,
      probabilityAbove: post.pAbove,
      category,
      influenceFlipped,
      adjustedMean: mine.length ? sum / mine.length : 0,
    };
  });

  return {
    effects,
    beta: Object.fromEntries(['intercept', ...covariates].map((name, a) => [name, beta[a] ?? 0])),
    covariates,
    tauCoach: Math.sqrt(tauC),
    tauInstitution: Math.sqrt(tauI),
    sigma: Math.sqrt(sigma2),
    iterations: Math.min(iterations, maxIterations),
    converged,
  };
}

/* ---------------------------------- funnel ---------------------------------- */

export interface FunnelLimit {
  n: number;
  /** Limits per interval level, keyed by the level ("0.8", "0.95"). */
  limits: Record<string, { lower: number; upper: number }>;
}

/**
 * Control limits for a funnel plot (Spiegelhalter 2005): target ± z·σ/√n for each squad size from the
 * smallest to the largest shown. Plotting against n, not ranking, is the point.
 */
export function funnelLimits(
  target: number,
  sigma: number,
  nMin: number,
  nMax: number,
  levels: readonly number[],
): FunnelLimit[] {
  const out: FunnelLimit[] = [];
  const from = Math.max(1, Math.floor(nMin));
  const to = Math.max(from, Math.ceil(nMax));
  for (let n = from; n <= to; n++) {
    const limits: FunnelLimit['limits'] = {};
    for (const level of levels) {
      const half = (intervalZ(level) * sigma) / Math.sqrt(n);
      limits[String(level)] = { lower: target - half, upper: target + half };
    }
    out.push({ n, limits });
  }
  return out;
}

/* ------------------------------ feedback survey ------------------------------ */

export interface FeedbackItemAggregate {
  code: string;
  mean: number;
  /** Count of answers 1…5. */
  distribution: number[];
}

export interface FeedbackAggregate {
  n: number;
  /** Fewer responses than the minimum: nothing per item is shown (FR-COA-08). */
  hidden: boolean;
  items: FeedbackItemAggregate[];
}

/** Aggregates of the anonymous survey, only when at least `minResponses` athletes answered. */
export function feedbackAggregate(
  responses: readonly Readonly<Record<string, number>>[],
  itemCodes: readonly string[],
  minResponses: number,
): FeedbackAggregate {
  const n = responses.length;
  if (n < minResponses) return { n, hidden: true, items: [] };
  return {
    n,
    hidden: false,
    items: itemCodes.map((code) => {
      const answers = responses
        .map((r) => r[code])
        .filter((x): x is number => Number.isInteger(x) && x! >= 1 && x! <= 5);
      const distribution = [1, 2, 3, 4, 5].map((k) => answers.filter((a) => a === k).length);
      return {
        code,
        mean: answers.length ? answers.reduce((a, x) => a + x, 0) / answers.length : 0,
        distribution,
      };
    }),
  };
}

/* ----------------------------------- periods ----------------------------------- */

/**
 * The review period ends on or before `today` (ISO dates), given the configured period ends in the
 * year ("MM-DD"), most recent first, `count` of them.
 */
export function recentPeriodEnds(today: string, ends: readonly string[], count: number): string[] {
  const year = Number(today.slice(0, 4));
  const all: string[] = [];
  for (let y = year; y >= year - Math.ceil(count / Math.max(ends.length, 1)) - 1; y--)
    for (const md of ends) all.push(`${y}-${md}`);
  return [...new Set(all)]
    .filter((d) => d <= today)
    .sort()
    .reverse()
    .slice(0, count);
}

/** Whole and part months between two ISO dates (30.4375-day months), never negative. */
export function monthsBetween(from: string, to: string): number {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  return Math.max(0, days / 30.4375);
}

/**
 * Sessions a squad timetable schedules in (from, to] (ISO dates): one per timetable entry on a matching
 * weekday (0 = Sunday). The denominator of the coach's session-logging rate (FR-COA-01).
 */
export function scheduledSessions(
  timetable: readonly { weekday: number }[],
  from: string,
  to: string,
): number {
  if (!timetable.length || to <= from) return 0;
  const perWeekday = new Array<number>(7).fill(0);
  for (const t of timetable) perWeekday[t.weekday] = (perWeekday[t.weekday] ?? 0) + 1;
  let n = 0;
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let d = Date.parse(`${from}T00:00:00Z`) + 86_400_000; d <= end; d += 86_400_000)
    n += perWeekday[new Date(d).getUTCDay()]!;
  return n;
}
