/**
 * The four headline performance metrics (Strength/Power, Speed, Endurance, Agility/Mobility). Everything a
 * score depends on is data: definitions, test mappings and weights, the coverage rule and the bands come from
 * the database and config, so a change there changes the score without a code change.
 */

export interface MetricMapping {
  metricCode: string;
  testCode: string;
  weight: number;
  /** null = every sport */
  sportCode: string | null;
  ageMin: number;
  ageMax: number;
  validFrom: string;
  validTo: string | null;
}

export interface MetricBand {
  min: number;
  code: string;
  en: string;
  hi: string;
}

export interface MetricInput {
  testCode: string;
  resultId: string;
  value: number;
  percentile: number;
  measuredOn: string;
  provisional: boolean;
  normVersion: string;
}

export interface MetricExplanationInput extends MetricInput {
  weight: number;
  /** The weight after re-normalising over the tests measured. */
  share: number;
}

export interface MetricScore {
  metricCode: string;
  /** 0–100, or null when coverage is below the minimum (Insufficient data). */
  score: number | null;
  /** Share of the applicable weight that was measured. */
  coverage: number;
  band: string | null;
  provisional: boolean;
  explanation: {
    formula: 'weighted_percentile';
    /** Applicable tests and their configured weights. */
    weights: Record<string, number>;
    minCoverage: number;
    inputs: MetricExplanationInput[];
    missing: string[];
  };
}

/**
 * Mappings that apply to an athlete on a date: the metric's tests for every sport or the athlete's sport,
 * the athlete's age, and the date's validity. A sport-specific mapping replaces the general one for the
 * same test.
 */
export function applicableMappings(
  mappings: readonly MetricMapping[],
  metricCode: string,
  ctx: { sportCode: string | null; age: number; on: string },
): MetricMapping[] {
  const fit = mappings.filter(
    (m) =>
      m.metricCode === metricCode &&
      (m.sportCode === null || m.sportCode === ctx.sportCode) &&
      ctx.age >= m.ageMin &&
      ctx.age <= m.ageMax &&
      m.validFrom <= ctx.on &&
      (m.validTo === null || m.validTo >= ctx.on),
  );
  const bySport = new Set(fit.filter((m) => m.sportCode !== null).map((m) => m.testCode));
  return fit.filter((m) => m.sportCode !== null || !bySport.has(m.testCode));
}

/** The band a score falls in: the highest band whose minimum it reaches (config `metrics.bands`). */
export function bandFor(score: number | null, bands: readonly MetricBand[]): MetricBand | null {
  if (score === null) return null;
  return [...bands].sort((a, b) => b.min - a.min).find((b) => score >= b.min) ?? null;
}

/**
 * A metric score: the weighted mean of the percentiles of the mapped tests measured (one, the latest, per
 * test), with weights re-normalised over the tests available. Below the metric's minimum coverage of mapped
 * weight, the score is withheld, never guessed (PRD §15.1).
 */
export function metricScore(
  metricCode: string,
  mappings: readonly MetricMapping[],
  inputs: readonly MetricInput[],
  opts: { minCoverage: number; bands: readonly MetricBand[] },
): MetricScore {
  const weights = Object.fromEntries(mappings.map((m) => [m.testCode, m.weight]));
  const total = mappings.reduce((a, m) => a + m.weight, 0);
  const latest = new Map<string, MetricInput>();
  for (const x of inputs) {
    if (!(x.testCode in weights)) continue;
    const have = latest.get(x.testCode);
    if (
      !have ||
      x.measuredOn > have.measuredOn ||
      (x.measuredOn === have.measuredOn && x.resultId > have.resultId)
    )
      latest.set(x.testCode, x);
  }
  const used = [...latest.values()];
  const usedWeight = used.reduce((a, x) => a + weights[x.testCode]!, 0);
  const coverage = total > 0 ? usedWeight / total : 0;
  const enough = used.length > 0 && coverage + 1e-9 >= opts.minCoverage;
  const score = enough
    ? used.reduce((a, x) => a + x.percentile * weights[x.testCode]!, 0) / usedWeight
    : null;
  const rounded = score === null ? null : Math.round(score * 10) / 10;
  return {
    metricCode,
    score: rounded,
    coverage: Math.round(coverage * 1000) / 1000,
    band: bandFor(rounded, opts.bands)?.code ?? null,
    provisional: used.some((x) => x.provisional),
    explanation: {
      formula: 'weighted_percentile',
      weights,
      minCoverage: opts.minCoverage,
      inputs: used
        .sort((a, b) => a.testCode.localeCompare(b.testCode))
        .map((x) => ({
          ...x,
          weight: weights[x.testCode]!,
          share: Math.round((weights[x.testCode]! / usedWeight) * 10_000) / 10_000,
        })),
      missing: Object.keys(weights)
        .filter((t) => !latest.has(t))
        .sort(),
    },
  };
}

export interface MetricTrend {
  /** Points per year, least squares over the last cycles with a score. */
  slopePerYear: number | null;
  cycles: number;
  direction: 'up' | 'down' | 'flat' | null;
  /** A contributing test changed reliably (|RCI| ≥ threshold) in the trend's direction over the window. */
  reliable: boolean;
}

/**
 * Trend over the last `cycles` scored points: the least-squares slope in points per year. Flat when the
 * change over the window is not reliable on any contributing test.
 */
export function metricTrend(
  series: readonly { asOf: string; score: number | null }[],
  cycles: number,
  reliableUp: boolean,
  reliableDown: boolean,
): MetricTrend {
  const pts = series
    .filter((p): p is { asOf: string; score: number } => p.score !== null)
    .sort((a, b) => a.asOf.localeCompare(b.asOf))
    .slice(-cycles);
  if (pts.length < 2) return { slopePerYear: null, cycles: pts.length, direction: null, reliable: false };
  const t0 = Date.parse(pts[0]!.asOf);
  const xs = pts.map((p) => (Date.parse(p.asOf) - t0) / (365.25 * 86_400_000));
  const ys = pts.map((p) => p.score);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const slope = sxx > 0 ? xs.reduce((a, x, i) => a + (x - mx) * (ys[i]! - my), 0) / sxx : 0;
  const reliable = slope > 0 ? reliableUp : slope < 0 ? reliableDown : false;
  return {
    slopePerYear: Math.round(slope * 10) / 10,
    cycles: pts.length,
    direction: reliable ? (slope > 0 ? 'up' : 'down') : 'flat',
    reliable,
  };
}
