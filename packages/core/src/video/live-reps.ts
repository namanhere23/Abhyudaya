import { z } from 'zod';
import { RepCounter, type RepThresholds } from './reps';
import type { VideoTestSetup } from './measure';

export const LIVE_SET_MAX_MS = 10 * 60 * 1000;
export const LIVE_SET_MAX_SAMPLES = 20_000;
export type AngleSample = [ms: number, angle: number | null];

export const liveRepInput = z.strictObject({
  sessionId: z.uuid(),
  testCode: z.enum(['PUSH_UPS', 'CURL_UPS']),
  measuredOn: z.iso.date(),
  modelVersion: z.string().min(1).max(80),
  criteria: z.strictObject({
    joint: z.enum(['elbow', 'hip', 'knee']),
    low: z.number(),
    high: z.number(),
    minRepMs: z.number().nonnegative(),
  }),
  count: z.number().int().nonnegative(),
  samples: z
    .array(z.tuple([z.number().int().min(0).max(LIVE_SET_MAX_MS), z.number().min(0).max(180).nullable()]))
    .min(3)
    .max(LIVE_SET_MAX_SAMPLES)
    .refine(
      (s) => s[0]?.[0] === 0 && s.every(([ms], i) => i === 0 || ms > s[i - 1]![0]),
      'Expected ordered frame timestamps starting at zero',
    ),
  confirmedOutlier: z.boolean().optional(),
});
export type LiveRepInput = z.infer<typeof liveRepInput>;

export function liveRepCriteria(test: VideoTestSetup) {
  if (test.kind !== 'reps' || test.low === undefined || test.high === undefined) return null;
  return { joint: test.joint ?? 'elbow', low: test.low, high: test.high, minRepMs: test.minRepMs ?? 0 };
}

/** The recorder and the API feed the same timestamped observations into this counter. */
export class LiveRepSet {
  readonly samples: AngleSample[] = [];
  private counter: RepCounter;
  private visible = 0;

  constructor(criteria: RepThresholds) {
    this.counter = new RepCounter(criteria);
  }

  add(ms: number, angle: number | null) {
    const t = Math.round(ms);
    const previous = this.samples.at(-1)?.[0];
    if (previous !== undefined && t <= previous) return;
    const i = this.samples.length;
    // Match the batch counter's maximum gap of one tenth of a second.
    if (previous !== undefined && t - previous > 100) this.counter.update(i, t, null);
    this.samples.push([t, angle]);
    if (angle !== null) this.visible++;
    this.counter.update(i, t, angle);
  }

  get analysis() {
    return this.counter.analysis;
  }
  get durationMs() {
    return this.samples.at(-1)?.[0] ?? 0;
  }
  get frameRate() {
    return this.durationMs ? Math.round(((this.samples.length - 1) * 1000) / this.durationMs) : 0;
  }
  get confidence() {
    const { count, reps } = this.analysis;
    return (
      (this.visible / Math.max(1, this.samples.length)) * (0.5 + (0.5 * count) / Math.max(1, reps.length))
    );
  }
}
