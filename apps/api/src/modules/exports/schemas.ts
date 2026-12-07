import { z } from 'zod';
import { NODE_LEVELS } from '../dashboards/nodes';
import { DATASETS } from './datasets';

export const exportInput = z.object({
  dataset: z.enum(DATASETS),
  format: z.enum(['csv', 'xlsx']).default('csv'),
  filters: z
    .object({
      institutionId: z.uuid().optional(),
      districtId: z.uuid().optional(),
      sportId: z.uuid().optional(),
      testCode: z.string().max(40).optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      level: z.enum(NODE_LEVELS).optional(),
      id: z.uuid().optional(),
      period: z.string().max(10).optional(),
    })
    .default({}),
  reason: z.string().trim().max(500).optional(),
  lang: z.enum(['en', 'hi']).default('en'),
});

export const exportView = z.object({
  id: z.uuid(),
  dataset: z.string(),
  format: z.string(),
  filters: z.record(z.string(), z.unknown()),
  rowCount: z.number(),
  status: z.string(),
  reason: z.string().nullable(),
  decisionNote: z.string().nullable(),
  decidedAt: z.string().nullable(),
  createdAt: z.string(),
});
export const exportList = z.array(exportView);
export const pendingList = z.array(
  z.object({
    id: z.uuid(),
    dataset: z.string(),
    format: z.string(),
    filters: z.record(z.string(), z.unknown()),
    rowCount: z.number(),
    reason: z.string().nullable(),
    createdAt: z.string(),
    userName: z.string().nullable(),
    positionTitle: z.string().nullable(),
  }),
);
export const decisionInput = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(500).optional(),
});
