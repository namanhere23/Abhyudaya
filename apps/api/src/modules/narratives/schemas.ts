import { z } from 'zod';

const lang = z.enum(['en', 'hi']);
const period = z.string().regex(/^\d{4}-\d{2}$/, 'Use YYYY-MM');
const reportKind = z.enum(['institution_report', 'district_report']);

export const athleteDraftInput = z.object({ lang: lang.optional(), period: period.optional() });

export const reportDraftInput = z.object({
  kind: reportKind,
  subjectId: z.uuid(),
  lang: lang.optional(),
  period: period.optional(),
});

export const reportListQuery = z.object({ kind: reportKind, subjectId: z.uuid(), period: period.optional() });

export const editInput = z.object({ text: z.string().trim().min(1).max(4000) });

export const decisionInput = z.object({
  decision: z.enum(['approve', 'reject']),
  /** Optional final wording, saved with the decision. */
  text: z.string().trim().min(1).max(4000).optional(),
});

export const narrativeView = z.object({
  id: z.uuid(),
  kind: z.enum(['athlete_summary', 'institution_report', 'district_report']),
  subjectType: z.string(),
  subjectId: z.uuid(),
  lang,
  period: z.string().nullable(),
  text: z.string(),
  draftText: z.string().nullable(),
  edited: z.boolean(),
  generator: z.enum(['llm', 'template']),
  model: z.string().nullable(),
  grounded: z.boolean(),
  fallback: z.string().nullable(),
  unsupported: z.array(z.string()),
  status: z.enum(['draft', 'approved', 'rejected']),
  maxWords: z.number().int(),
  approvedBy: z.object({ name: z.string(), nameHi: z.string().nullable() }).nullable(),
  approvedAt: z.string().nullable(),
  createdAt: z.string(),
});

export const narrativeList = z.array(narrativeView);
