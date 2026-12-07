import { z } from 'zod';
import { DQ_ACTIONS } from './service';

const num = z.number().nullable();

export const issueQuery = z.object({
  status: z.enum(['open', 'resolved', 'dismissed']).optional(),
  kind: z.string().max(60).optional(),
  severity: z.enum(['low', 'medium', 'high']).optional(),
  institutionId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const issueList = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      kind: z.string(),
      severity: z.string(),
      status: z.string(),
      institutionId: z.string().nullable(),
      institutionName: z.string().nullable(),
      districtName: z.string().nullable(),
      subjectType: z.string(),
      subjectId: z.string().nullable(),
      athleteId: z.string().nullable(),
      athleteName: z.string().nullable(),
      details: z.record(z.string(), z.unknown()),
      resolution: z.string().nullable(),
      resolutionNote: z.string().nullable(),
      resolvedAt: z.string().nullable(),
      updatedAt: z.string(),
    }),
  ),
  counts: z.array(z.object({ status: z.string(), kind: z.string(), n: z.number() })),
  total: num,
});

export const actionInput = z.object({
  action: z.enum(DQ_ACTIONS),
  note: z.string().trim().min(3).max(1000),
});
export const actionResult = z.object({
  id: z.uuid(),
  status: z.string(),
  resolution: z.string(),
  notified: z.number(),
});

export const scoreQuery = z.object({
  institutionId: z.uuid().optional(),
  history: z.coerce.number().int().min(1).max(24).default(6),
});
export const scoreView = z.object({
  mean: num,
  institutions: z.array(
    z.object({
      institutionId: z.string(),
      name: z.string(),
      districtName: z.string(),
      score: z.number(),
      periodEnd: z.string(),
      components: z.record(z.string(), z.number()),
      history: z.array(z.object({ periodEnd: z.string(), score: z.number() })),
    }),
  ),
});
