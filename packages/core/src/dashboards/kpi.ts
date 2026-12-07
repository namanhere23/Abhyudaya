/** KPI tile maths (FR-DSH-03): a value, the previous period's value and what the change means. */
export type KpiBetter = 'higher' | 'lower' | null;

export interface KpiComparison {
  value: number | null;
  previous: number | null;
  /** value − previous, or null when either is missing. */
  change: number | null;
  /** Whether the change is an improvement, a decline or neither (no direction, or no change). */
  trend: 'better' | 'worse' | 'same' | null;
}

export function compareKpi(
  value: number | null,
  previous: number | null,
  better: KpiBetter,
  decimals = 3,
): KpiComparison {
  if (value === null || previous === null) return { value, previous, change: null, trend: null };
  const f = 10 ** decimals;
  const change = Math.round((value - previous) * f) / f;
  if (change === 0 || better === null)
    return { value, previous, change, trend: change === 0 ? 'same' : null };
  const up = change > 0;
  return { value, previous, change, trend: up === (better === 'higher') ? 'better' : 'worse' };
}

/** A share, or null when there is nothing to divide by. */
export const share = (n: number, d: number): number | null => (d > 0 ? n / d : null);

/**
 * Class breaks for a choropleth legend (FR-DSH-08): quantile breaks over the values, deduplicated, so each
 * class holds about the same number of districts. Returns the upper bound of each class except the last.
 */
export function quantileBreaks(values: readonly number[], classes: number): number[] {
  const xs = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (xs.length < 2 || classes < 2) return [];
  const out: number[] = [];
  for (let i = 1; i < classes; i++) {
    const pos = (xs.length - 1) * (i / classes);
    const lo = Math.floor(pos);
    const v = xs[lo]! + (xs[Math.min(lo + 1, xs.length - 1)]! - xs[lo]!) * (pos - lo);
    const r = Math.round(v * 1000) / 1000;
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

/** The class (0-based) a value falls into, given upper bounds from `quantileBreaks`. */
export function classOf(value: number, breaks: readonly number[]): number {
  const i = breaks.findIndex((b) => value <= b);
  return i === -1 ? breaks.length : i;
}
