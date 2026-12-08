import { z } from 'zod';
import { selectionRubric, selectionReviewCandidate, selectionFinding } from './schemas';

export const reviewAnalysisSchema = z.object({
  scores: z.array(
    z.object({ token: z.string(), score: z.number().nullable(), evidenceIds: z.array(z.string()) }),
  ),
  findings: z.array(selectionFinding),
  totalFindings: z.number(),
  truncated: z.boolean(),
  rubricVersion: z.number(),
});
export const reviewAdviceSchema = z.object({
  findingId: z.string(),
  question: z.enum(['check_evidence', 'compare_records', 'check_threshold', 'resolve_tie']),
  explanation: z.string().max(1000),
});
export const reviewResponseInput = z
  .object({
    findingId: z.string().min(1).max(120),
    action: z.enum(['acknowledged', 'dismissed_with_reason', 'needs_evidence']),
    reason: z.string().trim().min(5).max(1000),
  })
  .strict();
export const reviewResponseSchema = reviewResponseInput.extend({ id: z.uuid(), createdAt: z.string() });
export const reviewRunSchema = z.object({
  id: z.uuid(),
  createdAt: z.string(),
  status: z.enum(['running', 'completed', 'failed']),
  stale: z.boolean(),
  lang: z.enum(['en', 'hi']),
  mode: z.enum(['ai_assisted', 'deterministic_only']),
  fallback: z.string().nullable(),
  model: z.string().nullable(),
  rubric: selectionRubric,
  candidates: z.array(selectionReviewCandidate),
  analysis: reviewAnalysisSchema,
  advice: z.array(reviewAdviceSchema),
  responses: z.array(reviewResponseSchema),
  reviewedAt: z.string().nullable(),
  reviewedReason: z.string().nullable(),
});
export const reviewSetupSchema = z.object({
  enabled: z.boolean(),
  canManage: z.boolean(),
  open: z.boolean(),
  revision: z.number(),
  catalog: z.array(
    z.object({ key: z.string(), basis: z.string(), label: z.string(), labelHi: z.string().nullable() }),
  ),
  suggestedFrom: z.string(),
  asOf: z.string(),
  rubric: selectionRubric.nullable(),
  runs: z.array(z.object({ id: z.uuid(), createdAt: z.string(), status: z.string(), lang: z.string() })),
});
export const approveRubricInput = z
  .object({
    rubric: selectionRubric,
    reason: z.string().trim().min(5).max(1000),
    expectedRevision: z.number().int().positive(),
  })
  .strict();
export const createReviewInput = z.object({ lang: z.enum(['en', 'hi']), requestId: z.uuid() }).strict();
export const closeReviewInput = z.object({ reason: z.string().trim().min(5).max(1000) }).strict();
export type ReviewSetup = z.infer<typeof reviewSetupSchema>;
export type ReviewRun = z.infer<typeof reviewRunSchema>;
export type ReviewResponseInput = z.infer<typeof reviewResponseInput>;
export type ReviewAnalysis = z.infer<typeof reviewAnalysisSchema>;
