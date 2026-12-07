/**
 * Badge and milestone rule engine (PRD §10.7, P16). Criteria are JSON stored in `badge_definitions`, so a
 * badge changes by editing data. A criterion is a comparison against one fact of the subject's snapshot,
 * or a combination of criteria:
 *
 *   { "fact": "metric.speed.score", "op": ">=", "value": 75 }
 *   { "all": [ … ] }   { "any": [ … ] }   { "not": { … } }
 *
 * A fact the snapshot does not have makes its comparison false, never an error, so a badge whose data is
 * missing is simply not earned.
 */
export type FactValue = number | boolean | string | null;
export type Facts = Readonly<Record<string, FactValue>>;

export const RULE_OPERATORS = ['>=', '<=', '>', '<', '==', '!=', 'in', 'between'] as const;
export type RuleOperator = (typeof RULE_OPERATORS)[number];

export type Criteria =
  | { fact: string; op: RuleOperator; value: FactValue | FactValue[] }
  | { all: Criteria[] }
  | { any: Criteria[] }
  | { not: Criteria };

function compare(
  actual: FactValue | undefined,
  op: RuleOperator,
  expected: FactValue | FactValue[],
): boolean {
  if (actual === undefined || actual === null) return false;
  switch (op) {
    case '==':
      return actual === expected;
    case '!=':
      return actual !== expected;
    case 'in':
      return Array.isArray(expected) && expected.includes(actual);
    case 'between': {
      if (!Array.isArray(expected) || expected.length !== 2 || typeof actual !== 'number') return false;
      const [lo, hi] = expected as number[];
      return actual >= lo! && actual <= hi!;
    }
    default: {
      if (typeof actual !== 'number' || typeof expected !== 'number') return false;
      if (op === '>=') return actual >= expected;
      if (op === '<=') return actual <= expected;
      if (op === '>') return actual > expected;
      return actual < expected;
    }
  }
}

/** True when the facts satisfy the criteria. */
export function evaluate(criteria: Criteria, facts: Facts): boolean {
  if ('all' in criteria) return criteria.all.every((c) => evaluate(c, facts));
  if ('any' in criteria) return criteria.any.some((c) => evaluate(c, facts));
  if ('not' in criteria) return !evaluate(criteria.not, facts);
  return compare(facts[criteria.fact], criteria.op, criteria.value);
}

/** Problems with a criteria document (for the admin editor and the seed check); empty when valid. */
export function validateCriteria(c: unknown, path = 'criteria'): string[] {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return [`${path}: expected an object`];
  const o = c as Record<string, unknown>;
  for (const k of ['all', 'any'] as const)
    if (k in o) {
      const list = o[k];
      if (!Array.isArray(list) || !list.length) return [`${path}.${k}: expected a non-empty list`];
      return list.flatMap((x, i) => validateCriteria(x, `${path}.${k}[${i}]`));
    }
  if ('not' in o) return validateCriteria(o.not, `${path}.not`);
  const errors: string[] = [];
  if (typeof o.fact !== 'string' || !o.fact) errors.push(`${path}.fact: expected a fact name`);
  if (!RULE_OPERATORS.includes(o.op as RuleOperator))
    errors.push(`${path}.op: unknown operator ${String(o.op)}`);
  if (!('value' in o)) errors.push(`${path}.value: missing`);
  else if ((o.op === 'in' || o.op === 'between') && !Array.isArray(o.value))
    errors.push(`${path}.value: expected a list for ${String(o.op)}`);
  return errors;
}

/** Every fact a criteria document reads, so the runner can warn about facts it does not compute. */
export function factsUsed(c: Criteria): string[] {
  if ('all' in c) return [...new Set(c.all.flatMap(factsUsed))];
  if ('any' in c) return [...new Set(c.any.flatMap(factsUsed))];
  if ('not' in c) return factsUsed(c.not);
  return [c.fact];
}

export type Repeatable = 'once' | 'per_season' | 'per_cycle';

/** The first day (ISO) of the season containing `date`; the season starts on `seasonStart` (MM-DD). */
export function seasonStartOn(date: string, seasonStart: string): string {
  const year = Number(date.slice(0, 4));
  const start = `${year}-${seasonStart}`;
  return date >= start ? start : `${year - 1}-${seasonStart}`;
}

/**
 * The key that makes an award unique: once ever, once per season ("season:2026-04-01") or once per
 * progress cycle ("cycle:2026-09-30"). Awarding twice with the same key is a no-op (unique index).
 */
export function periodKey(
  repeatable: Repeatable,
  on: string,
  seasonStart: string,
  cycleEnd?: string | null,
): string | null {
  if (repeatable === 'once') return 'once';
  if (repeatable === 'per_season') return `season:${seasonStartOn(on, seasonStart)}`;
  return cycleEnd ? `cycle:${cycleEnd}` : null;
}
