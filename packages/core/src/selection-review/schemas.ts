import { z } from 'zod';

const key = z.string().trim().min(1).max(120);
const finite = z.number().finite();
const percentile = finite.min(0).max(100);
const weight = finite.min(0).max(1);

export const selectionScopeInput = z
  .object({
    scopeLevel: z.enum(['state', 'division']),
    scopeId: z.uuid().nullable(),
    reason: z.string().trim().min(10).max(1000),
  })
  .strict()
  .refine((v) => (v.scopeLevel === 'state' ? v.scopeId === null : v.scopeId !== null), {
    message: 'State scope has no ID; division scope requires one',
  });

/** Values are already normalized by their owning service; comparisons never mix raw units. */
export const selectionReviewCriterion = z
  .object({
    key,
    label: z.string().trim().min(1).max(160),
    basis: key,
    weight,
    minWeight: weight,
    maxWeight: weight,
    minimum: percentile.nullable(),
  })
  .strict()
  .refine((c) => c.minWeight <= c.weight && c.weight <= c.maxWeight, {
    message: 'The official weight must be within its permitted scenario range',
  });

export const selectionRubric = z
  .object({
    version: z.number().int().positive(),
    formula: z.literal('weighted_percentile_v1'),
    asOf: z.iso.date(),
    validFrom: z.iso.date(),
    criteria: z.array(selectionReviewCriterion).min(1).max(30),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.validFrom > r.asOf) ctx.addIssue({ code: 'custom', message: 'Invalid evidence window' });
    if (new Set(r.criteria.map((c) => c.key)).size !== r.criteria.length)
      ctx.addIssue({ code: 'custom', message: 'Criterion keys must be unique' });
    if (Math.abs(r.criteria.reduce((sum, c) => sum + c.weight, 0) - 1) > 1e-9)
      ctx.addIssue({ code: 'custom', message: 'Weights must sum to one' });
  });

export const selectionReviewSettings = z
  .object({
    enabled: z.boolean(),
    maxCandidates: z.number().int().positive().max(5000),
    maxFindings: z.number().int().positive().max(1000),
    maxScenarios: z.number().int().positive().max(100),
    scoreTolerance: finite.min(0).max(100),
    decimals: z.number().int().min(0).max(6),
    aiEnabled: z.boolean(),
    maxTokens: z.number().int().positive().max(16000),
    timeoutMs: z.number().int().min(1000).max(120000),
  })
  .strict();

export const selectionEvidence = z
  .object({
    id: key,
    criterionKey: key,
    sourceId: z.uuid(),
    sourceVersion: key,
    measuredOn: z.iso.date(),
    basis: key,
    percentile,
    verified: z.boolean(),
    superseded: z.boolean(),
  })
  .strict();

export const selectionReviewCandidate = z
  .object({
    token: key,
    category: key,
    decision: z.enum(['selected', 'waitlist', 'not_selected']).nullable(),
    evidence: z.array(selectionEvidence).max(300),
  })
  .strict();

export const selectionFinding = z.object({
  id: key,
  kind: z.enum([
    'missing_evidence',
    'ineligible_evidence',
    'minimum_not_met',
    'excluded_comparable',
    'boundary_tie',
  ]),
  candidates: z.array(key).min(1).max(2),
  criterionKey: key.nullable(),
  evidenceIds: z.array(key),
  values: z.array(finite),
});
export const selectionScenarioInput = z
  .object({
    weights: z.record(key, weight),
  })
  .strict();

export type SelectionRubric = z.infer<typeof selectionRubric>;
export type SelectionReviewSettings = z.infer<typeof selectionReviewSettings>;
export type SelectionReviewCandidate = z.infer<typeof selectionReviewCandidate>;
export type SelectionFinding = z.infer<typeof selectionFinding>;
