import { describe, expect, it } from 'vitest';
import { binomialFunnelLimits, histogramBins, normalQuantile } from './charts';

describe('normalQuantile', () => {
  it('matches standard z values', () => {
    expect(normalQuantile(0.975)).toBeCloseTo(1.96, 2);
    expect(normalQuantile(0.999)).toBeCloseTo(3.09, 2);
    expect(normalQuantile(0.5)).toBeCloseTo(0, 6);
    expect(normalQuantile(0.025)).toBeCloseTo(-1.96, 2);
  });
});

describe('binomialFunnelLimits', () => {
  it('gives symmetric limits around the overall rate that narrow as n grows', () => {
    const rows = binomialFunnelLimits(0.3, [10, 100, 1000], [0.95, 0.998]);
    expect(rows).toHaveLength(3);
    const [small, , large] = rows;
    expect(small!.limits[0]!.low).toBeCloseTo(0.3 - 1.96 * Math.sqrt((0.3 * 0.7) / 10), 3);
    expect(small!.limits[0]!.high - 0.3).toBeCloseTo(0.3 - small!.limits[0]!.low, 6);
    expect(large!.limits[1]!.high - large!.limits[1]!.low).toBeLessThan(
      small!.limits[1]!.high - small!.limits[1]!.low,
    );
  });
  it('clamps limits to [0, 1]', () => {
    const [r] = binomialFunnelLimits(0.05, [5], [0.998]);
    expect(r!.limits[0]!.low).toBe(0);
    expect(r!.limits[0]!.high).toBeLessThanOrEqual(1);
  });
});

describe('histogramBins', () => {
  it('counts values into equal-width bins including the maximum', () => {
    const bins = histogramBins([1, 2, 2, 3, 4, 5], 4);
    expect(bins).toHaveLength(4);
    expect(bins.reduce((a, b) => a + b.count, 0)).toBe(6);
    expect(bins[0]!.from).toBe(1);
    expect(bins[3]!.to).toBe(5);
    expect(bins[3]!.count).toBe(2);
  });
  it('handles empty and constant input', () => {
    expect(histogramBins([], 5)).toEqual([]);
    expect(histogramBins([7, 7, 7], 5)).toEqual([{ from: 7, to: 7, count: 3 }]);
  });
});
