import { z } from 'zod';
import { CASE_STATES, isoDateSchema, MEASUREMENT_METHODS, PROGRESS_STATUSES } from '@khel/core';
import { athleteAnalytics } from '../analytics/schemas';
import { athleteSummarySchema } from '../training/schemas';
import { roadmapItem } from '../goals/schemas';

const named = { nameEn: z.string(), nameHi: z.string().nullable() };

export const dashboard = z.object({
  header: z.object({
    id: z.uuid(),
    humanId: z.string(),
    ...named,
    sex: z.string(),
    dateOfBirth: z.string(),
    age: z.number(),
    photoUrl: z.string().nullable(),
    paraClassification: z.string().nullable(),
    consentStatus: z.string(),
    sportName: z.string().nullable(),
    sportNameHi: z.string().nullable(),
    institutionId: z.uuid().nullable(),
    institutionName: z.string().nullable(),
    institutionNameHi: z.string().nullable(),
    coach: z.object({ id: z.uuid(), humanId: z.string(), ...named }).nullable(),
    squad: z.object({ id: z.uuid(), name: z.string() }).nullable(),
    qrPayload: z.string(),
    maskedFields: z.array(z.string()).optional(),
  }),
  status: z
    .object({ status: z.enum(PROGRESS_STATUSES), reason: z.string().nullable(), cycleEnd: z.string() })
    .nullable(),
  analytics: athleteAnalytics.nullable(),
  trajectory: z
    .object({
      points: z.array(
        z.object({ cycleEnd: z.string(), c: z.number().nullable(), status: z.enum(PROGRESS_STATUSES) }),
      ),
      expected: z.object({ watchBelow: z.number(), stalledBelow: z.number() }),
    })
    .nullable(),
  training: athleteSummarySchema.nullable(),
  goals: z.object({ active: z.number(), proposed: z.number(), next: roadmapItem.nullable() }).nullable(),
  competitions: z.array(
    z.object({
      id: z.uuid(),
      competitionId: z.uuid(),
      competitionName: z.string(),
      competitionNameHi: z.string().nullable(),
      level: z.string(),
      startOn: z.string(),
      eventName: z.string(),
      eventNameHi: z.string(),
      performance: z.number().nullable(),
      unit: z.string().nullable(),
      rank: z.number().nullable(),
      medal: z.enum(['gold', 'silver', 'bronze']).nullable(),
      verification: z.string(),
    }),
  ),
  cases: z
    .object({
      open: z.number(),
      items: z.array(
        z.object({
          id: z.uuid(),
          type: z.string(),
          severity: z.string(),
          state: z.enum(CASE_STATES),
          deadlineAt: z.string(),
        }),
      ),
    })
    .nullable(),
  gamification: z
    .object({
      recentAwards: z.array(z.object({ badgeCode: z.string(), awardedAt: z.string() })),
      personalRecords: z.number(),
    })
    .nullable(),
});

export const rangeQuery = z.object({ from: isoDateSchema.optional(), to: isoDateSchema.optional() });

export const trainingHistory = z.array(
  z.object({
    sessionId: z.uuid(),
    sessionDate: z.string(),
    squadId: z.uuid(),
    squadName: z.string(),
    typeTags: z.array(z.string()),
    actualMinutes: z.number(),
    squadRpe: z.number(),
    status: z.string(),
    reason: z.string().nullable(),
    rpe: z.number().nullable(),
    load: z.number(),
  }),
);

export const assessmentHistory = z.array(
  z.object({
    testCode: z.string(),
    nameEn: z.string(),
    nameHi: z.string(),
    unit: z.string(),
    direction: z.enum(['higher', 'lower']),
    decimals: z.number(),
    isGrowth: z.boolean(),
    points: z.array(
      z.object({
        resultId: z.uuid(),
        measuredOn: z.string(),
        value: z.number().nullable(),
        method: z.enum(MEASUREMENT_METHODS),
        eventId: z.uuid().nullable(),
        eventName: z.string().nullable(),
        percentile: z.number().nullable(),
        provisional: z.boolean().nullable(),
      }),
    ),
  }),
);
