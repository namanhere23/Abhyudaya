import { describe, expect, it } from 'vitest';
import {
  coachRequestInputSchema,
  feedbackResponseSchema,
  requestDecisionSchema,
  surveyOpenSchema,
} from './coaching';

describe('coaching inputs', () => {
  it('accepts only fixed 1–5 answers in the feedback survey, never free text', () => {
    expect(feedbackResponseSchema.safeParse({ scores: { explains: 4, safe: 5 } }).success).toBe(true);
    expect(feedbackResponseSchema.safeParse({ scores: { explains: 6 } }).success).toBe(false);
    expect(feedbackResponseSchema.safeParse({ scores: { explains: 'great coach' } }).success).toBe(false);
    expect(feedbackResponseSchema.safeParse({ scores: { explains: 4 }, comment: 'hello' }).success).toBe(
      false,
    );
  });

  it('needs a justification, a decision reason and a survey that closes after it opens', () => {
    expect(coachRequestInputSchema.safeParse({ type: 'equipment', justification: 'hurdles' }).success).toBe(
      false,
    );
    expect(requestDecisionSchema.safeParse({ decision: 'rejected', reason: 'no' }).success).toBe(false);
    expect(
      surveyOpenSchema.safeParse({ term: '2026 T2', opensOn: '2026-12-10', closesOn: '2026-12-01' }).success,
    ).toBe(false);
    expect(
      surveyOpenSchema.safeParse({ term: '2026 T2', opensOn: '2026-12-01', closesOn: '2026-12-21' }).success,
    ).toBe(true);
  });
});
