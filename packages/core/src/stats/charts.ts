/**
 * Small statistics used by charts on web and mobile (PRD §13.6). Pure functions: identical numbers on
 * the device and the server.
 */

/** Inverse standard normal CDF (Acklam's rational approximation, |error| < 1.2e-9). */
export function normalQuantile(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError('p must be in (0, 1)');
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1,
    2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1,
    -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968,
    2.938163982698783,
  ];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) /
      ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1)
    );
  }
  if (p > 1 - lo) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) /
    (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1)
  );
}

export interface FunnelLimitRow {
  n: number;
  limits: { level: number; low: number; high: number }[];
}

/**
 * Control limits for a proportion around an overall rate, for funnel plots comparing institutions or
 * coaches (normal approximation to the binomial). `levels` are two-sided coverage, e.g. 0.95, 0.998.
 */
export function binomialFunnelLimits(overall: number, ns: number[], levels: number[]): FunnelLimitRow[] {
  const zs = levels.map((l) => ({ level: l, z: normalQuantile(1 - (1 - l) / 2) }));
  return ns.map((n) => {
    const se = n > 0 ? Math.sqrt((overall * (1 - overall)) / n) : Infinity;
    return {
      n,
      limits: zs.map(({ level, z }) => ({
        level,
        low: Math.max(0, overall - z * se),
        high: Math.min(1, overall + z * se),
      })),
    };
  });
}

export interface HistogramBin {
  from: number;
  to: number;
  count: number;
}

/** Equal-width bins over the data range; the last bin includes the maximum. */
export function histogramBins(values: number[], binCount: number): HistogramBin[] {
  const xs = values.filter((v) => Number.isFinite(v));
  if (!xs.length) return [];
  const min = Math.min(...xs);
  const max = Math.max(...xs);
  if (min === max) return [{ from: min, to: max, count: xs.length }];
  const k = Math.max(1, Math.floor(binCount));
  const width = (max - min) / k;
  const bins: HistogramBin[] = Array.from({ length: k }, (_, i) => ({
    from: min + i * width,
    to: i === k - 1 ? max : min + (i + 1) * width,
    count: 0,
  }));
  for (const v of xs) bins[Math.min(k - 1, Math.floor((v - min) / width))]!.count++;
  return bins;
}
