import type { Direction } from '../scoring/attempts';

/** The age category an athlete competes in: the first configured upper limit above their age, e.g. "U14". */
export function ageCategoryAt(age: number, limits: readonly number[]): string {
  const limit = [...limits].sort((a, b) => a - b).find((l) => age < l);
  return limit === undefined ? 'OPEN' : `U${limit}`;
}

export interface BenchmarkLevel {
  level: string;
  order: number;
  value: number;
  source: string;
}

/**
 * The next level up: the lowest-order benchmark the athlete has not reached (for timed tests, a lower value
 * is better). Null when every level is reached.
 */
export function nextBenchmark(
  current: number,
  levels: readonly BenchmarkLevel[],
  direction: Direction,
): BenchmarkLevel | null {
  const reached = (b: BenchmarkLevel) => (direction === 'lower' ? current <= b.value : current >= b.value);
  return [...levels].sort((a, b) => a.order - b.order).find((b) => !reached(b)) ?? null;
}

export interface Gap {
  level: string;
  target: number;
  /** Distance still to go, in the test's unit (always positive). */
  units: number;
  /** That distance as a percentage of the target. */
  percent: number;
}

export function gapTo(current: number, target: BenchmarkLevel, _direction?: Direction): Gap {
  const units = Math.abs(target.value - current);
  return {
    level: target.level,
    target: target.value,
    units: round(units, 3),
    percent: round((units / Math.abs(target.value)) * 100, 1),
  };
}

export interface Projection {
  /** Years to reach the target at the expected rate, with a range; null when not reached on current trend. */
  years: { low: number; mid: number; high: number } | null;
  ratePerYear: number;
}

/**
 * Projected time to target (PRD §15.5): the gap divided by the expected yearly improvement of similar
 * athletes (the change along the athlete's own centile with age), widened to a range by ±`spread`.
 * "Not reached on the current trend" when the expected rate is not an improvement or the athlete's progress
 * is falling behind (composite c at or below `stallC`).
 */
export function projectTime(
  gapUnits: number,
  expectedRatePerYear: number,
  compositeC: number | null,
  opts: { spread: number; stallC: number; maxYears: number },
): Projection {
  const rate = round(expectedRatePerYear, 4);
  if (gapUnits <= 0) return { years: { low: 0, mid: 0, high: 0 }, ratePerYear: rate };
  if (!(expectedRatePerYear > 0) || (compositeC !== null && compositeC <= opts.stallC))
    return { years: null, ratePerYear: rate };
  const mid = gapUnits / expectedRatePerYear;
  if (mid > opts.maxYears) return { years: null, ratePerYear: rate };
  return {
    years: {
      low: round(gapUnits / (expectedRatePerYear * (1 + opts.spread)), 1),
      mid: round(mid, 1),
      high: round(gapUnits / (expectedRatePerYear * (1 - opts.spread)), 1),
    },
    ratePerYear: rate,
  };
}

/* ----------------------------- focus-area rules ----------------------------- */

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { fact: string; op: '<' | '<=' | '>' | '>=' | '==' | '!='; value: number | string | boolean };

export interface Triggered {
  fact: string;
  op: string;
  threshold: unknown;
  actual: number | string | boolean;
}

/**
 * Evaluates a rule condition over facts (e.g. `metric.speed.score`, `test.SPRINT_30M.percentile`). A missing
 * fact never satisfies a comparison. Returns the comparisons that made the rule fire, so every suggestion
 * names what triggered it (FR-ANL-03); null when the rule does not fire.
 */
export function evaluateCondition(
  cond: Condition,
  facts: Readonly<Record<string, number | string | boolean | null | undefined>>,
): Triggered[] | null {
  if ('all' in cond) {
    const parts = cond.all.map((c) => evaluateCondition(c, facts));
    return parts.every((p) => p !== null) ? (parts.flat() as Triggered[]) : null;
  }
  if ('any' in cond) {
    const parts = cond.any
      .map((c) => evaluateCondition(c, facts))
      .filter((p): p is Triggered[] => p !== null);
    return parts.length ? parts.flat() : null;
  }
  const actual = facts[cond.fact];
  if (actual === null || actual === undefined) return null;
  const v = cond.value;
  const ok =
    cond.op === '=='
      ? actual === v
      : cond.op === '!='
        ? actual !== v
        : typeof actual === 'number' &&
          typeof v === 'number' &&
          (cond.op === '<'
            ? actual < v
            : cond.op === '<='
              ? actual <= v
              : cond.op === '>'
                ? actual > v
                : actual >= v);
  return ok ? [{ fact: cond.fact, op: cond.op, threshold: v, actual }] : null;
}

export interface FocusRule {
  code: string;
  sportCode: string | null;
  condition: Condition;
  focusEn: string;
  focusHi: string;
  rationale: string;
}

export interface FocusArea {
  code: string;
  focusEn: string;
  focusHi: string;
  rationale: string;
  triggeredBy: Triggered[];
}

/** Focus areas whose rule fires for the athlete's sport (or every sport), each naming its triggers. */
export function focusAreas(
  rules: readonly FocusRule[],
  sportCode: string | null,
  facts: Readonly<Record<string, number | string | boolean | null | undefined>>,
): FocusArea[] {
  const out: FocusArea[] = [];
  for (const r of rules) {
    if (r.sportCode !== null && r.sportCode !== sportCode) continue;
    const hit = evaluateCondition(r.condition, facts);
    if (hit)
      out.push({
        code: r.code,
        focusEn: r.focusEn,
        focusHi: r.focusHi,
        rationale: r.rationale,
        triggeredBy: hit,
      });
  }
  return out;
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
