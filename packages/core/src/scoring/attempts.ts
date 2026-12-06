/** Scoring rules shared by devices (offline instant feedback) and the server (PRD FR-ASM-06). */
export type ScoringRule = 'best' | 'mean' | 'last';
export type Direction = 'higher' | 'lower';

/**
 * The recorded value of a trial from its attempts: the best attempt (highest, or lowest for timed tests),
 * their mean, or the last one. Rounded to the test's decimals. Returns null when there are no attempts.
 */
export function scoreAttempts(
  attempts: number[],
  rule: ScoringRule,
  direction: Direction,
  decimals: number,
): number | null {
  const xs = attempts.filter((v) => Number.isFinite(v));
  if (!xs.length) return null;
  let v: number;
  if (rule === 'last') v = xs[xs.length - 1]!;
  else if (rule === 'mean') v = xs.reduce((a, b) => a + b, 0) / xs.length;
  else v = direction === 'lower' ? Math.min(...xs) : Math.max(...xs);
  const f = 10 ** Math.max(0, decimals);
  return Math.round(v * f) / f;
}

/** Session load in arbitrary units: session RPE (0–10) × minutes (Foster's session-RPE method). */
export function sessionLoad(rpe: number, minutes: number): number {
  return Math.round(rpe * minutes * 10) / 10;
}

export interface PlausibilityBandInput {
  sex?: string[];
  ageMin: number;
  ageMax: number;
  min: number;
  max: number;
}

/** The plausibility band that applies to an athlete, or undefined when none matches. */
export function plausibilityBand<T extends PlausibilityBandInput>(
  bands: T[],
  sex: string,
  age: number,
): T | undefined {
  return bands.find((b) => (!b.sex?.length || b.sex.includes(sex)) && age >= b.ageMin && age < b.ageMax);
}
