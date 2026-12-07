import { z } from 'zod';
import { isoDateSchema } from '@khel/core';

const text = z.string().trim().min(1).max(200);

export const goalInput = z.object({
  kind: z.enum(['test', 'metric', 'custom']),
  titleEn: text,
  titleHi: text.nullish(),
  testCode: z
    .string()
    .regex(/^[A-Z0-9_]{2,40}$/)
    .nullish(),
  metricCode: z
    .string()
    .regex(/^[a-z0-9_]{2,40}$/)
    .nullish(),
  targetValue: z.number().finite().nullish(),
  startOn: isoDateSchema.optional(),
  targetDate: isoDateSchema,
  notes: z.string().trim().max(2000).nullish(),
  milestones: z
    .array(
      z.object({
        titleEn: text,
        titleHi: text.nullish(),
        targetValue: z.number().finite().nullable(),
        dueOn: isoDateSchema,
      }),
    )
    .max(12)
    .optional(),
});

export const goalPatch = z.object({
  version: z.number().int().positive(),
  status: z.enum(['active', 'achieved', 'missed', 'cancelled']).optional(),
  titleEn: text.optional(),
  titleHi: text.nullish(),
  targetValue: z.number().finite().nullish(),
  targetDate: isoDateSchema.optional(),
  notes: z.string().trim().max(2000).nullish(),
});

const progress = z.object({
  current: z.number().nullable(),
  percent: z.number().nullable(),
  expectedPercent: z.number(),
  achieved: z.boolean(),
  onSchedule: z.boolean().nullable(),
});

export const goalView = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  kind: z.enum(['test', 'metric', 'benchmark', 'custom']),
  titleEn: z.string(),
  titleHi: z.string().nullable(),
  testCode: z.string().nullable(),
  metricCode: z.string().nullable(),
  baselineValue: z.number().nullable(),
  targetValue: z.number().nullable(),
  unit: z.string().nullable(),
  direction: z.enum(['higher', 'lower']).nullable(),
  startOn: z.string(),
  targetDate: z.string(),
  status: z.enum(['proposed', 'active', 'achieved', 'missed', 'cancelled']),
  achievedOn: z.string().nullable(),
  proposedByAthlete: z.boolean(),
  notes: z.string().nullable(),
  version: z.number(),
  progress,
  milestones: z.array(
    z.object({
      id: z.uuid(),
      titleEn: z.string(),
      titleHi: z.string().nullable(),
      targetValue: z.number().nullable(),
      dueOn: z.string(),
      reached: z.boolean(),
    }),
  ),
});

export const roadmapItem = z.object({
  goalId: z.uuid(),
  goalTitleEn: z.string(),
  goalTitleHi: z.string().nullable(),
  milestoneId: z.uuid(),
  titleEn: z.string(),
  titleHi: z.string().nullable(),
  targetValue: z.number().nullable(),
  unit: z.string().nullable(),
  dueOn: z.string(),
  reached: z.boolean(),
  overdue: z.boolean(),
});

export const goalList = z.object({ goals: z.array(goalView), timeline: z.array(roadmapItem) });

export const goalPreview = z.object({
  baselineValue: z.number().nullable(),
  unit: z.string().nullable(),
  direction: z.enum(['higher', 'lower']).nullable(),
  ladder: z.array(z.object({ level: z.string(), order: z.number(), value: z.number() })),
  milestones: z.array(
    z.object({
      level: z.string(),
      titleEn: z.string(),
      titleHi: z.string().nullable(),
      targetValue: z.number().nullable(),
      dueOn: z.string(),
    }),
  ),
});
