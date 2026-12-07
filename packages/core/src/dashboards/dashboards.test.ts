import { describe, expect, it } from 'vitest';
import {
  formatKpi,
  formatKpiChange,
  classOf,
  clipPeriod,
  compareKpi,
  csvCell,
  lastCompletePeriod,
  exportNeedsApproval,
  parsePeriod,
  periodOf,
  periodSeries,
  previousPeriod,
  quantileBreaks,
  share,
  exportCsv,
  watermarkText,
} from './index';

describe('reporting periods', () => {
  it('finds months and quarters, their keys and bounds', () => {
    expect(periodOf('month', '2026-02-14')).toEqual({
      kind: 'month',
      key: '2026-02',
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(periodOf('quarter', '2026-11-30')).toEqual({
      kind: 'quarter',
      key: '2026-Q4',
      from: '2026-10-01',
      to: '2026-12-31',
    });
    expect(parsePeriod('2024-02')!.to).toBe('2024-02-29');
    expect(parsePeriod('2026-Q1')!.to).toBe('2026-03-31');
    expect(parsePeriod('2026-13')).toBeNull();
    expect(parsePeriod('2026-Q5')).toBeNull();
  });

  it('steps back across years and builds trend series', () => {
    expect(previousPeriod(parsePeriod('2026-01')!).key).toBe('2025-12');
    expect(previousPeriod(parsePeriod('2026-Q1')!).key).toBe('2025-Q4');
    expect(lastCompletePeriod('month', '2026-12-01').key).toBe('2026-11');
    expect(lastCompletePeriod('quarter', '2026-12-07').key).toBe('2026-Q3');
    expect(periodSeries(parsePeriod('2026-02')!, 4).map((p) => p.key)).toEqual([
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
    expect(clipPeriod(parsePeriod('2026-12')!, '2026-12-07').to).toBe('2026-12-07');
    expect(clipPeriod(parsePeriod('2026-11')!, '2026-12-07').to).toBe('2026-11-30');
  });
});

describe('KPI tiles and map classes', () => {
  it('compares with the previous period in the direction that counts', () => {
    expect(compareKpi(0.82, 0.78, 'higher')).toEqual({
      value: 0.82,
      previous: 0.78,
      change: 0.04,
      trend: 'better',
    });
    expect(compareKpi(0.12, 0.09, 'lower').trend).toBe('worse');
    expect(compareKpi(5, 5, 'higher').trend).toBe('same');
    expect(compareKpi(5, 3, null).trend).toBeNull();
    expect(compareKpi(null, 3, 'higher')).toMatchObject({ change: null, trend: null });
    expect(share(3, 0)).toBeNull();
    expect(share(1, 4)).toBe(0.25);
  });

  it('makes quantile class breaks and places values in classes', () => {
    const b = quantileBreaks([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 5);
    expect(b).toEqual([28, 46, 64, 82]);
    expect(classOf(10, b)).toBe(0);
    expect(classOf(46, b)).toBe(1);
    expect(classOf(100, b)).toBe(4);
    expect(quantileBreaks([5, 5, 5, 5], 4)).toEqual([5]);
    expect(quantileBreaks([1], 4)).toEqual([]);
  });
});

describe('exports', () => {
  it('watermarks with the user, position, export id and time in IST', () => {
    const w = watermarkText({
      userName: 'Meera Rao',
      positionTitle: 'DSO Barabanki',
      at: '2026-12-07T06:30:00Z',
      exportId: 'x1',
    });
    expect(w).toContain('Meera Rao (DSO Barabanki)');
    expect(w).toContain('07-12-2026 12:00 IST');
    expect(w).toContain('x1');
  });

  it('needs approval above the limit unless the exporter can approve', () => {
    expect(exportNeedsApproval(1001, 1000, false)).toBe(true);
    expect(exportNeedsApproval(1000, 1000, false)).toBe(false);
    expect(exportNeedsApproval(5000, 1000, true)).toBe(false);
  });

  it('writes CSV safely: quotes, newlines and formula injection', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell(null)).toBe('');
    const csv = exportCsv(
      'W',
      [
        { key: 'n', label: 'Name' },
        { key: 'v', label: 'Value' },
      ],
      [{ n: 'Asha', v: 1.5 }],
    );
    expect(csv).toBe('# W\r\nName,Value\r\nAsha,1.5\r\n');
  });
});

describe('KPI display', () => {
  it('formats values by unit with Indian grouping', () => {
    expect(formatKpi('percent', 0.824)).toBe('82%');
    expect(formatKpi('count', 123456)).toBe('1,23,456');
    expect(formatKpi('score', 61.26)).toBe('61.3');
    expect(formatKpi('index', null)).toBe('—');
  });

  it('formats changes with a sign, in points for shares', () => {
    expect(formatKpiChange('percent', 0.12)).toBe('+12 pt');
    expect(formatKpiChange('percent', -0.05)).toBe('−5 pt');
    expect(formatKpiChange('count', 0)).toBe('±0');
    expect(formatKpiChange('score', -1.54)).toBe('−1.5');
    expect(formatKpiChange('count', null)).toBeUndefined();
  });
});
