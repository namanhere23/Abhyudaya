/** Shared checks for the master-data editors (FR-ADM-02), run in the browser and again on the server. */

const OPERATORS = ['<', '<=', '>', '>=', '==', '!='] as const;

/** Test weights of a metric must be non-negative and sum to 1 (to three decimals). */
export function checkWeights(weights: readonly number[]): { ok: boolean; sum: number } {
  const sum = Math.round(weights.reduce((a, b) => a + b, 0) * 1000) / 1000;
  return { ok: weights.length > 0 && weights.every((w) => w >= 0) && sum === 1, sum };
}

/**
 * Problems with a focus-area rule condition: `all`/`any` lists or a `{fact, op, value}` comparison, the
 * grammar `evaluateCondition` understands. Empty when valid.
 */
export function validateCondition(c: unknown, path = 'condition'): string[] {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return [`${path}: expected an object`];
  const o = c as Record<string, unknown>;
  for (const k of ['all', 'any'] as const)
    if (k in o) {
      const list = o[k];
      if (!Array.isArray(list) || !list.length) return [`${path}.${k}: expected a non-empty list`];
      return list.flatMap((x, i) => validateCondition(x, `${path}.${k}[${i}]`));
    }
  if (!('fact' in o) && !('op' in o)) return [`${path}: expected all, any or a comparison`];
  const errors: string[] = [];
  if (typeof o.fact !== 'string' || !o.fact) errors.push(`${path}.fact: expected a fact name`);
  if (!OPERATORS.includes(o.op as (typeof OPERATORS)[number]))
    errors.push(`${path}.op: unknown operator ${String(o.op)}`);
  if (!['number', 'string', 'boolean'].includes(typeof o.value))
    errors.push(`${path}.value: expected a number, text or yes/no`);
  return errors;
}
