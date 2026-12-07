import { z } from 'zod';
import { CONSENT_PURPOSES } from '@khel/core';
import { dashboard } from '../athlete-insights/schemas';
import { metricSummary } from '../analytics/schemas';
import { profileView } from '../gamification/schemas';
import { roadmapItem } from '../goals/schemas';

const named = { nameEn: z.string(), nameHi: z.string().nullable() };
const reviewer = z.object({ name: z.string(), nameHi: z.string().nullable() }).nullable();

export const portalAthlete = z.object({
  id: z.uuid(),
  humanId: z.string(),
  ...named,
  institutionName: z.string().nullable(),
  institutionNameHi: z.string().nullable(),
  consentPurposes: z.array(z.string()),
});

export const portalView = z.object({
  athlete: z.object({
    id: z.uuid(),
    humanId: z.string(),
    ...named,
    age: z.number(),
    sportName: z.string().nullable(),
    sportNameHi: z.string().nullable(),
    institutionName: z.string().nullable(),
    institutionNameHi: z.string().nullable(),
    coach: z.object(named).nullable(),
    squad: z.string().nullable(),
  }),
  status: dashboard.shape.status,
  metrics: z.array(metricSummary),
  tests: z.array(
    z.object({
      testCode: z.string(),
      nameEn: z.string(),
      nameHi: z.string(),
      unit: z.string(),
      decimals: z.number(),
      value: z.number(),
      percentile: z.number(),
    }),
  ),
  goals: z.array(
    z.object({
      id: z.uuid(),
      titleEn: z.string(),
      titleHi: z.string().nullable(),
      targetValue: z.number().nullable(),
      unit: z.string().nullable(),
      targetDate: z.string(),
      status: z.enum(['active', 'proposed', 'achieved', 'missed', 'cancelled']),
      percent: z.number().nullable(),
      onSchedule: z.boolean().nullable(),
      notes: z.string().nullable(),
    }),
  ),
  nextTarget: roadmapItem.nullable(),
  upcomingTests: z.array(
    z.object({
      id: z.uuid(),
      name: z.string().nullable(),
      scheduledOn: z.string(),
      batteryNameEn: z.string().nullable(),
      batteryNameHi: z.string().nullable(),
    }),
  ),
  upcomingCompetitions: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      nameHi: z.string().nullable(),
      level: z.string(),
      startOn: z.string(),
      endOn: z.string(),
      venue: z.string().nullable(),
    }),
  ),
  summaries: z.array(
    z.object({
      lang: z.enum(['en', 'hi']),
      text: z.string(),
      period: z.string().nullable(),
      generator: z.string(),
      approvedBy: reviewer,
      approvedAt: z.union([z.date(), z.string()]).nullable(),
    }),
  ),
  gamification: z
    .object({
      level: profileView.shape.level,
      xp: z.number(),
      badges: z.array(
        z.object({
          code: z.string(),
          icon: z.string(),
          tier: z.string(),
          nameEn: z.string(),
          nameHi: z.string(),
          lastAwardedAt: z.date().nullable(),
        }),
      ),
      personalRecords: profileView.shape.personalRecords,
      records: z.array(
        z.object({
          testCode: z.string(),
          nameEn: z.string(),
          nameHi: z.string(),
          unit: z.string(),
          decimals: z.number(),
          scopeLevel: z.string(),
          value: z.number(),
          held: z.boolean(),
          best: z.number(),
          holderName: z.string().nullable(),
        }),
      ),
    })
    .nullable(),
  wellness: z.object({ enabled: z.boolean(), lastCheckinOn: z.string().nullable() }),
  /** Shown before a family withdraws consent: how soon every device stops. */
  withdrawalEffectHours: z.number(),
  contact: z
    .object({
      name: z.string(),
      nameHi: z.string().nullable(),
      address: z.string().nullable(),
      head: z
        .object({
          title: z.string(),
          titleHi: z.string().nullable(),
          name: z.string(),
          nameHi: z.string().nullable(),
          phone: z.string().nullable(),
        })
        .nullable(),
    })
    .nullable(),
});

export const portalWithdraw = z.object({ purposes: z.array(z.enum(CONSENT_PURPOSES)).min(1) });
