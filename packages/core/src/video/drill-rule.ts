import { z } from 'zod';
import { POSE } from './pose';

/** MediaPipe body landmarks. Unqualified names use one visible side consistently within a condition. */
export const drillLandmarks = {
  ...POSE,
  innerEye: [1, 4],
  eye: [2, 5],
  outerEye: [3, 6],
  ear: [7, 8],
  mouth: [9, 10],
  pinky: [17, 18],
  indexFinger: [19, 20],
  thumb: [21, 22],
} as const;
export const drillParts = Object.keys(drillLandmarks) as (keyof typeof drillLandmarks)[];
export const drillPoint = z
  .string()
  .regex(new RegExp(`^(?:(?:left|right)\\.)?(${drillParts.join('|')})$|^nose$`));
export const drillMeasure = z.enum(['angle', 'vertical', 'horizontal', 'distance']);
export const drillComparison = z.enum(['atMost', 'below', 'atLeast', 'above']);
export const drillCondition = z
  .strictObject({
    measure: drillMeasure,
    a: drillPoint,
    b: drillPoint,
    c: drillPoint.optional(),
    compare: drillComparison,
    value: z.number().min(-300).max(300),
  })
  .superRefine((p, ctx) => {
    if (
      p.a === p.b ||
      (p.measure === 'angle' && (!p.c || p.a === p.c || p.b === p.c || p.value < 0 || p.value > 180))
    )
      ctx.addIssue({ code: 'custom', message: 'Use distinct landmarks and an angle from 0 to 180 degrees.' });
    if (p.measure === 'distance' && p.value < 0)
      ctx.addIssue({ code: 'custom', message: 'Distance cannot be negative.' });
  });
export const drillPose = z.strictObject({
  match: z.enum(['all', 'any']),
  conditions: z.array(drillCondition).min(1).max(8),
});
export const drillStep = drillPose.extend({ holdMs: z.number().int().min(0).max(120000) });
export const drillRule = z
  .strictObject({
    version: z.literal(1),
    mode: z.enum(['cycle', 'hold']),
    ready: drillPose,
    steps: z.array(drillStep).min(1).max(8),
    goal: z
      .strictObject({
        repetitions: z.number().int().min(1).max(5000),
        withinMs: z.number().int().positive().max(120000).optional(),
      })
      .optional(),
  })
  .refine((r) => r.mode !== 'hold' || r.steps.length === 1, { message: 'A hold has one target position.' });
export const drillDraft = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('ready'), title: z.string().trim().min(1).max(120), rule: drillRule }),
  z.strictObject({
    status: z.enum(['clarify', 'unsupported', 'unavailable']),
    message: z.string().trim().min(1).max(600),
  }),
]);
export type DrillRule = z.infer<typeof drillRule>;
export type DrillPose = z.infer<typeof drillPose>;
export type DrillCondition = z.infer<typeof drillCondition>;
export type DrillDraft = z.infer<typeof drillDraft>;
