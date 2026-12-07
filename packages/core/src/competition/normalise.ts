/**
 * Cross-event normalisation (PRD FR-CMP-05): a performance as a percentile among results of the same
 * event, age category and sex. Mid-rank, oriented so higher is always better (a faster time is a higher
 * percentile).
 */
export function percentileInGroup(
  values: readonly number[],
  value: number,
  direction: 'higher' | 'lower',
): number | null {
  if (!values.length) return null;
  let below = 0;
  let equal = 0;
  for (const v of values) {
    const better = direction === 'lower' ? v > value : v < value;
    if (better) below++;
    else if (v === value) equal++;
  }
  return Math.round(((below + equal / 2) / values.length) * 1000) / 10;
}

/** A licensed scoring table (e.g. World Athletics points) plugged in by configuration [C]. */
export interface ScoringTable {
  readonly version: string;
  points(eventCode: string, sex: string, performance: number): number | null;
}

export interface Normalised {
  method: 'percentile_in_category';
  /** Results in the comparison group, including this one. */
  groupSize: number;
  percentile: number | null;
  tableVersion: string | null;
  points: number | null;
}
