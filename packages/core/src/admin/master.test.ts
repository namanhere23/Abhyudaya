import { describe, expect, it } from 'vitest';
import { checkWeights, validateCondition } from './master';

describe('master data checks (P19-T05)', () => {
  it('accepts metric weights that sum to 1 and names the sum when they do not', () => {
    expect(checkWeights([0.5, 0.3, 0.2])).toEqual({ ok: true, sum: 1 });
    expect(checkWeights([0.1 + 0.2, 0.7])).toEqual({ ok: true, sum: 1 });
    expect(checkWeights([0.5, 0.4])).toEqual({ ok: false, sum: 0.9 });
    expect(checkWeights([])).toEqual({ ok: false, sum: 0 });
    expect(checkWeights([1.2, -0.2]).ok).toBe(false);
  });

  it('checks a focus-area condition against the grammar the analytics engine evaluates', () => {
    expect(validateCondition({ fact: 'metric.speed.score', op: '<', value: 40 })).toEqual([]);
    expect(
      validateCondition({
        all: [{ fact: 'a', op: '>=', value: 1 }, { any: [{ fact: 'b', op: '==', value: 'x' }] }],
      }),
    ).toEqual([]);
    expect(validateCondition({ fact: 'a', op: 'between', value: [1, 2] })).toEqual([
      'condition.op: unknown operator between',
      'condition.value: expected a number, text or yes/no',
    ]);
    expect(validateCondition({ not: { fact: 'a', op: '<', value: 1 } })).toEqual([
      'condition: expected all, any or a comparison',
    ]);
    expect(validateCondition({ all: [] })).toEqual(['condition.all: expected a non-empty list']);
    expect(validateCondition({ fact: '', op: '<' })).toEqual([
      'condition.fact: expected a fact name',
      'condition.value: expected a number, text or yes/no',
    ]);
  });
});
