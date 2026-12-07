import { z } from 'zod';
import { CONSENT_PURPOSES } from '@khel/core';
import { DPR_KINDS, DPR_OUTCOMES } from './dpr';

export const grievanceInput = z.object({
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().min(10).max(4000),
  athleteId: z.uuid().optional(),
});

export const grievanceView = z.object({
  id: z.uuid(),
  ackNumber: z.string(),
  category: z.string(),
  description: z.string(),
  submitterName: z.string(),
  subjectType: z.string().nullable(),
  subjectId: z.uuid().nullable(),
  status: z.string(),
  dueAt: z.date(),
  daysLeft: z.number().nullable(),
  overdue: z.boolean(),
  resolution: z.string().nullable(),
  resolvedAt: z.date().nullable(),
  createdAt: z.date(),
});

export const grievanceList = z.array(grievanceView.extend({ handlerName: z.string().nullable() }));

export const dprInput = z.object({
  kind: z.enum(DPR_KINDS),
  athleteId: z.uuid(),
  details: z.string().trim().min(5).max(4000),
});

export const dprView = z.object({
  id: z.uuid(),
  ref: z.string(),
  kind: z.enum(DPR_KINDS),
  athleteId: z.uuid().nullable(),
  requesterName: z.string(),
  details: z.string().nullable(),
  status: z.enum(['open', ...DPR_OUTCOMES]),
  dueAt: z.date(),
  daysLeft: z.number().nullable(),
  overdue: z.boolean(),
  response: z.string().nullable(),
  closedAt: z.date().nullable(),
  createdAt: z.date(),
});

export const dprList = z.array(
  dprView.extend({
    athlete: z.object({ humanId: z.string(), nameEn: z.string(), nameHi: z.string().nullable() }).nullable(),
  }),
);

export const dprClose = z.object({
  outcome: z.enum(DPR_OUTCOMES),
  response: z.string().trim().min(5).max(4000),
});

export const consentRegistry = z.array(
  z.object({
    id: z.uuid(),
    athleteId: z.uuid(),
    humanId: z.string(),
    nameEn: z.string(),
    nameHi: z.string().nullable(),
    noticeVersion: z.string(),
    purposes: z.array(z.string()),
    withdrawnPurposes: z.array(z.string()),
    method: z.string(),
    givenAt: z.date(),
    withdrawnAt: z.date().nullable(),
    guardianName: z.string().nullable(),
  }),
);

export const consentRegistryQuery = z.object({
  purpose: z.enum(CONSENT_PURPOSES).optional(),
  withdrawn: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(200),
});
