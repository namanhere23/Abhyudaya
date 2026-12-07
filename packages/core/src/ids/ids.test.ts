import { describe, expect, it } from 'vitest';
import { verhoeffCheckDigit, verhoeffValidate } from './verhoeff';
import { formatHumanId, isValidHumanId, parseHumanId } from './human-id';
import { isUuid, uuidv7, uuidv7Time } from './uuid';

describe('Verhoeff', () => {
  it('matches the published reference value', () => {
    expect(verhoeffCheckDigit('236')).toBe(3);
    expect(verhoeffValidate('2363')).toBe(true);
    expect(verhoeffValidate('2364')).toBe(false);
  });

  // ~380k validations: pure CPU, so give it room when every workspace's suites run in parallel.
  it('detects every single-digit substitution and adjacent transposition', { timeout: 30_000 }, () => {
    let seed = 42;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let n = 0; n < 2000; n++) {
      const body = Array.from({ length: 8 }, () => Math.floor(rnd() * 10)).join('');
      const full = body + verhoeffCheckDigit(body);
      expect(verhoeffValidate(full)).toBe(true);
      for (let i = 0; i < full.length; i++) {
        for (let d = 0; d < 10; d++) {
          if (String(d) === full[i]) continue;
          const bad = full.slice(0, i) + d + full.slice(i + 1);
          expect(verhoeffValidate(bad)).toBe(false);
        }
        if (i < full.length - 1 && full[i] !== full[i + 1]) {
          const swapped = full.slice(0, i) + full[i + 1] + full[i] + full.slice(i + 2);
          expect(verhoeffValidate(swapped)).toBe(false);
        }
      }
    }
  });
});

describe('human IDs', () => {
  it('formats and parses athlete, coach and institution IDs', () => {
    const a = formatHumanId('athlete', 123, 2026);
    expect(a).toMatch(/^UPA-26-000123-\d$/);
    expect(parseHumanId(a)).toEqual({ kind: 'athlete', year: 26, seq: 123 });
    const c = formatHumanId('coach', 42, 2025);
    expect(c).toMatch(/^UPC-25-00042-\d$/);
    expect(parseHumanId(c)?.kind).toBe('coach');
    const i = formatHumanId('institution', 7);
    expect(i).toMatch(/^UPI-0007-\d$/);
    expect(isValidHumanId(i.toLowerCase())).toBe(true);
  });

  it('rejects corrupted IDs and bad input', () => {
    const a = formatHumanId('athlete', 555, 2026);
    const last = Number(a.at(-1));
    expect(isValidHumanId(a.slice(0, -1) + ((last + 1) % 10))).toBe(false);
    expect(isValidHumanId('UPA-26-12-1')).toBe(false);
    expect(() => formatHumanId('athlete', 0, 2026)).toThrow();
    expect(() => formatHumanId('athlete', 1)).toThrow();
    expect(() => formatHumanId('institution', 10000)).toThrow();
  });
});

describe('uuidv7', () => {
  it('is a valid, time-ordered UUID', () => {
    const ids = Array.from({ length: 500 }, (_, i) => uuidv7(1_760_000_000_000 + Math.floor(i / 50)));
    ids.forEach((id) => expect(isUuid(id)).toBe(true));
    expect([...ids].sort()).toEqual(ids);
    expect(uuidv7Time(ids[0]!)).toBe(1_760_000_000_000);
    expect(ids[0]![14]).toBe('7');
    expect(new Set(ids).size).toBe(500);
  });
});
