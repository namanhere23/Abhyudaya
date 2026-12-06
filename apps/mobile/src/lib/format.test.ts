import { describe, expect, it } from 'vitest';
import { displayName, fmtDate, todayIst } from './format';

describe('mobile formatting', () => {
  it('shows dates as DD-MM-YYYY in India time', () => {
    expect(fmtDate('2026-12-05')).toBe('05-12-2026');
    expect(fmtDate('2026-12-05T20:00:00Z')).toBe('06-12-2026'); // 01:30 IST next day
  });
  it('uses the India date for "today"', () => {
    expect(todayIst(new Date('2026-12-05T19:00:00Z'))).toBe('2026-12-06');
  });
  it('picks the Hindi name when Hindi is on and one exists', () => {
    expect(displayName({ nameEn: 'Asha Verma', nameHi: 'आशा वर्मा' }, 'hi')).toBe('आशा वर्मा');
    expect(displayName({ nameEn: 'Asha Verma', nameHi: null }, 'hi')).toBe('Asha Verma');
    expect(displayName({ name: 'Stadium' }, 'en')).toBe('Stadium');
  });
});
