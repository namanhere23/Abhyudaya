import { formatIndianNumber } from '../time';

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

/** Decimals shown for a KPI unit: counts whole, scores and indices to one place. */
const KPI_DECIMALS: Record<string, number> = { count: 0, score: 1, index: 1 };

/** A KPI value for display, identical on web and phone: shares as whole percentages, numbers grouped. */
export function formatKpi(unit: string, v: number | null): string {
  if (v === null) return '—';
  if (unit === 'percent') return `${Math.round(v * 100)}%`;
  return formatIndianNumber(v, KPI_DECIMALS[unit] ?? 0);
}

/** A KPI change for display: "+12 pt" for shares, "+8" for counts, "−1.5" for scores; undefined if none. */
export function formatKpiChange(unit: string, change: number | null): string | undefined {
  if (change === null) return undefined;
  const sign = change > 0 ? '+' : change < 0 ? '−' : '±';
  const abs = Math.abs(change);
  if (unit === 'percent') return `${sign}${Math.round(abs * 100)} pt`;
  return `${sign}${formatIndianNumber(abs, unit === 'count' ? 0 : 1)}`;
}
