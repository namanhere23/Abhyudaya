import { describe, expect, it } from 'vitest';
import { plausibilityBand, scoreAttempts, sessionLoad } from './attempts';
import { canonicalJson, parseSignatureHeader, pushSigningInput } from '../sync/canonical';

describe('scoreAttempts', () => {
  it('takes the best attempt in the right direction', () => {
    expect(scoreAttempts([6.91, 6.84, 7.02], 'best', 'lower', 2)).toBe(6.84);
    expect(scoreAttempts([1.82, 1.95, 1.9], 'best', 'higher', 2)).toBe(1.95);
  });
  it('supports mean and last, rounding to the test decimals', () => {
    expect(scoreAttempts([10, 11, 11], 'mean', 'higher', 1)).toBe(10.7);
    expect(scoreAttempts([3, 5], 'last', 'higher', 0)).toBe(5);
  });
  it('ignores non-finite attempts and returns null for none', () => {
    expect(scoreAttempts([Number.NaN, 4], 'best', 'higher', 0)).toBe(4);
    expect(scoreAttempts([], 'best', 'higher', 0)).toBeNull();
  });
});

describe('sessionLoad and plausibility', () => {
  it('multiplies session RPE by minutes', () => {
    expect(sessionLoad(6, 90)).toBe(540);
  });
  it('picks the band for sex and age (upper bound exclusive)', () => {
    const bands = [
      { sex: ['F'], ageMin: 10, ageMax: 14, min: 4, max: 9 },
      { ageMin: 10, ageMax: 14, min: 3.5, max: 9 },
      { ageMin: 14, ageMax: 99, min: 3, max: 8 },
    ];
    expect(plausibilityBand(bands, 'F', 12)?.min).toBe(4);
    expect(plausibilityBand(bands, 'M', 12)?.min).toBe(3.5);
    expect(plausibilityBand(bands, 'M', 14)?.min).toBe(3);
    expect(plausibilityBand(bands, 'M', 9)).toBeUndefined();
  });
});

describe('push signing input', () => {
  it('is independent of key order and round-trips the header', () => {
    expect(pushSigningInput(1700000000, { b: 1, a: [{ d: 2, c: null }] })).toBe(
      '1700000000.{"a":[{"c":null,"d":2}],"b":1}',
    );
    expect(canonicalJson({ x: undefined, y: 1 })).toBe('{"y":1}');
    expect(parseSignatureHeader(`t=1700000000,v1=${'a'.repeat(64)}`)).toEqual({
      t: 1700000000,
      v1: 'a'.repeat(64),
    });
    expect(parseSignatureHeader('t=x,v1=zz')).toBeNull();
  });
});
