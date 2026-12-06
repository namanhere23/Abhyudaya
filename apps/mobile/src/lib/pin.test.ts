import { describe, expect, it } from 'vitest';
import { attemptUnlock, checkPin, hashPin, shouldLock } from './pin';

const salt = new Uint8Array(16).fill(7);

describe('app PIN', () => {
  it('stores only a salted hash and checks it', () => {
    const rec = hashPin('4821', salt, 1000);
    expect(JSON.stringify(rec)).not.toContain('4821');
    expect(checkPin('4821', rec)).toBe(true);
    expect(checkPin('4822', rec)).toBe(false);
    expect(checkPin('48', rec)).toBe(false);
    expect(() => hashPin('12ab', salt)).toThrow();
  });

  it('counts wrong tries and locks out at the limit', () => {
    const rec = hashPin('123456', salt, 1000);
    let failures = 0;
    const tries = ['000000', '111111', '222222'].map((p) => {
      const r = attemptUnlock(p, rec, failures, 3);
      failures = r.failures;
      return r.result;
    });
    expect(tries).toEqual([
      { ok: false, remaining: 2, lockedOut: false },
      { ok: false, remaining: 1, lockedOut: false },
      { ok: false, remaining: 0, lockedOut: true },
    ]);
    expect(attemptUnlock('123456', rec, 2, 3)).toEqual({ result: { ok: true }, failures: 0 });
  });

  it('locks after the configured time in the background', () => {
    expect(shouldLock(null, 1e9, 15)).toBe(false);
    expect(shouldLock(0, 14 * 60_000, 15)).toBe(false);
    expect(shouldLock(0, 15 * 60_000, 15)).toBe(true);
  });
});
