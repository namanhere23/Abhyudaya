import { z } from 'zod';
import { addDays, isoDate } from '../time';

import { sleepPulsePattern } from './pattern';
import { matchedSleepWeek } from './week';
export { sleepPulsePattern, matchedSleepWeek };
export { sleepComparisons } from './sleep';
export const wearableRetentionDays = z.number().int().min(1).max(3650);
export const wearableSourcesConfig = z
  .object({ file: z.boolean(), healthConnect: z.boolean(), googleHealth: z.boolean() })
  .strict();
export const sleepSettings = z.object({
  days: z.number().int().min(7).max(365),
  pairs: z.number().int().min(3),
  weeks: z.number().int().min(3),
});
export const wearableMetrics = ['restingHr', 'sleepMinutes', 'steps', 'rmssd', 'sdnn'] as const;
export type WearableMetric = (typeof wearableMetrics)[number];
export const wearableSource = z.enum(['simulated', 'file', 'healthConnect', 'googleHealth']);
export type WearableSource = z.infer<typeof wearableSource>;
export const wearableReading = z
  .object({
    date: z.iso.date(),
    metric: z.enum(wearableMetrics),
    revision: z.number().int().positive().max(2147483647),
    value: z.number().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable(),
  })
  .strict()
  .refine(
    ({ value, metric }) =>
      value === null ||
      ((metric !== 'sleepMinutes' || value <= 1440) &&
        (metric !== 'steps' || Number.isSafeInteger(value)) &&
        (!['restingHr', 'rmssd', 'sdnn'].includes(metric) || value > 0)),
    'Invalid daily measurement',
  );
export type WearableReading = z.infer<typeof wearableReading>;
export const wearableSnapshot = z
  .object({
    connectionId: z.uuid(),
    capturedAt: z.iso.datetime(),
    from: z.iso.date(),
    through: z.iso.date(),
    readings: z.array(wearableReading).max(180),
  })
  .strict();
export type WearableSnapshot = z.infer<typeof wearableSnapshot>;
export const wearableBatch = z.object({ readings: z.array(wearableReading).min(1).max(512) }).strict();
export const wearableSettings = z
  .object({
    days: z.number().int().min(2).max(180),
    minDays: z.number().int().positive(),
    minCell: z.number().int().min(2),
  })
  .refine((x) => x.minDays <= x.days);
export const wearableGrant = z
  .object({
    source: wearableSource,
    notice: z.literal('wearables-v1'),
    metrics: z
      .array(z.enum(wearableMetrics))
      .min(1)
      .max(5)
      .refine((xs) => new Set(xs).size === xs.length),
    coach: z.boolean(),
    regional: z.boolean(),
  })
  .strict();
export type WearableGrant = z.infer<typeof wearableGrant>;
export type DailyPoint = Pick<WearableReading, 'metric' | 'date' | 'value'>;
function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2;
}
/** Input contains the current revision of each daily metric from a single source and method epoch. */
export function analyzeWearables(
  points: readonly DailyPoint[],
  asOf: string,
  settings: z.infer<typeof wearableSettings>,
) {
  const start = isoDate(addDays(new Date(asOf + 'T00:00:00Z'), -settings.days));
  return wearableMetrics.map((metric) => {
    const series = points.filter(
      (p) => p.metric === metric && p.date >= start && p.date <= asOf && p.value !== null,
    );
    const prior = series.filter((p) => p.date < asOf).map((p) => p.value!);
    const current = series.find((p) => p.date === asOf)?.value ?? null;
    const baseline = prior.length >= settings.minDays ? median(prior) : null;
    const delta = current !== null && baseline !== null ? current - baseline : null;
    const transform = metric === 'rmssd' ? Math.log : (n: number) => n;
    const transformed = prior.map(transform);
    const centre = transformed.length ? median(transformed) : 0;
    const mad = transformed.length ? median(transformed.map((x) => Math.abs(x - centre))) : 0;
    return {
      metric,
      current,
      baseline,
      delta,
      days: prior.length,
      window: settings.days,
      standardized:
        current !== null && baseline !== null && mad > 0
          ? (transform(current) - centre) / (1.4826 * mad)
          : null,
    };
  });
}
export type WearableTimeline = {
  date: string;
  source: WearableSource;
  metrics: WearableMetric[];
  points: (DailyPoint & { revision: number; receivedAt: string })[];
  sleepWeek?: ReturnType<typeof matchedSleepWeek>;
  sleepPulse?: ReturnType<typeof sleepPulsePattern>;
  evidence: ReturnType<typeof analyzeWearables>;
  coach: boolean;
  regional: boolean;
  connectionId: string;
};
export interface WearableMember {
  id: string;
  name: string;
  connected: boolean;
  latestDate?: string | null;
}
export interface WearableCohort {
  participants: number | null;
  minCell: number;
  current: number | null;
  analyzable: number | null;
}
export interface WearableContext {
  reviewPending: boolean;
  sessions: { date: string; minutes: number; load: number; individual: boolean }[];
  assessments: {
    date: string;
    code: string;
    unit: string;
    value: number | null;
    method: string;
    version: string;
  }[];
}
