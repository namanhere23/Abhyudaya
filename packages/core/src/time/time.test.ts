import { describe, expect, it } from 'vitest';
import {
  ageCategory,
  ageInYears,
  decimalAge,
  formatDateIST,
  formatDateTimeIST,
  formatIndianNumber,
  isMinor,
  istHour,
  relativeAgeQuarter,
} from './index';

describe('age', () => {
  it('computes decimal and whole ages', () => {
    expect(decimalAge('2010-01-01', '2025-01-01')).toBeCloseTo(15, 2);
    expect(ageInYears('2008-02-29', '2026-02-28')).toBe(17);
    expect(ageInYears('2008-02-29', '2026-03-01')).toBe(18);
    expect(isMinor('2010-05-05', '2026-01-01')).toBe(true);
  });

  it('computes age categories', () => {
    expect(ageCategory('2012-06-01', 2026, [14, 16, 18])).toBe('U16');
    expect(ageCategory('2000-06-01', 2026, [14, 16, 18])).toBeNull();
  });

  it('computes relative-age quarters for any cut-off', () => {
    expect(relativeAgeQuarter('2011-01-15')).toBe(1);
    expect(relativeAgeQuarter('2011-05-15')).toBe(2);
    expect(relativeAgeQuarter('2011-09-30')).toBe(3);
    expect(relativeAgeQuarter('2011-12-31')).toBe(4);
    expect(relativeAgeQuarter('2011-08-10', '08-01')).toBe(1);
    expect(relativeAgeQuarter('2011-07-20', '08-01')).toBe(4);
  });
});

describe('formatting', () => {
  it('formats IST dates', () => {
    expect(formatDateIST('2026-12-06')).toBe('06-12-2026');
    expect(formatDateIST('2026-12-05T20:00:00Z')).toBe('06-12-2026');
    expect(formatDateTimeIST('2026-12-05T20:00:00Z')).toBe('06-12-2026 01:30');
    expect(istHour('2026-12-05T15:30:00Z')).toBe(21);
  });

  it('uses Indian digit grouping', () => {
    expect(formatIndianNumber(100000)).toBe('1,00,000');
    expect(formatIndianNumber(1234567.5)).toBe('12,34,567.5');
    expect(formatIndianNumber(999)).toBe('999');
    expect(formatIndianNumber(-27000000, 2)).toBe('-2,70,00,000.00');
    expect(formatIndianNumber(Number.NaN)).toBe('—');
  });
});
