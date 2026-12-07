import { z } from 'zod';
import { isoDateSchema } from './registry';

const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters').max(1000);

/** A coach's context note beside their review (FR-COA-03). */
export const coachNoteInputSchema = z.object({
  text: z.string().trim().min(3).max(2000),
  /** The review period the note explains; omitted for a general note. */
  periodEnd: isoDateSchema.optional(),
});
export type CoachNoteInput = z.infer<typeof coachNoteInputSchema>;

export const PLAN_ACTION_TYPES = ['course', 'mentoring', 'equipment', 'assistant', 'other'] as const;
export type PlanActionType = (typeof PLAN_ACTION_TYPES)[number];
export const PLAN_STATUSES = ['draft', 'agreed', 'completed'] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export const PLAN_ACTION_STATUSES = ['open', 'done', 'cancelled'] as const;
export type PlanActionStatus = (typeof PLAN_ACTION_STATUSES)[number];

const planAction = z.object({
  type: z.enum(PLAN_ACTION_TYPES),
  description: z.string().trim().min(3).max(500),
  /** The person responsible; the coach when omitted. */
  ownerUserId: z.uuid().optional(),
  dueOn: isoDateSchema,
});

/** A development plan agreed at the review meeting (FR-COA-04). */
export const developmentPlanInputSchema = z.object({
  reviewPeriodEnd: isoDateSchema,
  actions: z.array(planAction).min(1).max(20),
});
export type DevelopmentPlanInput = z.infer<typeof developmentPlanInputSchema>;

export const planUpdateSchema = z.object({ status: z.enum(['agreed', 'completed']) });
export const planActionUpdateSchema = z.object({ status: z.enum(['done', 'cancelled']) });

export const COACH_REQUEST_TYPES = ['equipment', 'assistant', 'training'] as const;
export type CoachRequestType = (typeof COACH_REQUEST_TYPES)[number];

/** A coach's request, with its justification (FR-COA-06). */
export const coachRequestInputSchema = z.object({
  type: z.enum(COACH_REQUEST_TYPES),
  justification: z.string().trim().min(10, 'Explain the request in at least 10 characters').max(2000),
});
export type CoachRequestInput = z.infer<typeof coachRequestInputSchema>;

/** The district officer's decision, always with a reason. */
export const requestDecisionSchema = z.object({ decision: z.enum(['approved', 'rejected']), reason });
export type RequestDecision = z.infer<typeof requestDecisionSchema>;

/** Opening the termly athlete feedback survey for coaches in scope (FR-COA-08). */
export const surveyOpenSchema = z
  .object({
    term: z.string().trim().min(2).max(40),
    opensOn: isoDateSchema,
    closesOn: isoDateSchema,
    /** Only these coaches; every active coach in scope when omitted. */
    coachIds: z.array(z.uuid()).min(1).max(500).optional(),
  })
  .refine((v) => v.closesOn >= v.opensOn, { path: ['closesOn'], message: 'Closes before it opens' });
export type SurveyOpenInput = z.infer<typeof surveyOpenSchema>;

/**
 * One athlete's answers: fixed items on a 1–5 scale and nothing else. There is no free-text field; the app
 * points to the grievance channel instead (PRD §21).
 */
export const feedbackResponseSchema = z.strictObject({
  scores: z.record(z.string().regex(/^[a-z_]{2,30}$/), z.number().int().min(1).max(5)),
});
export type FeedbackResponseInput = z.infer<typeof feedbackResponseSchema>;
