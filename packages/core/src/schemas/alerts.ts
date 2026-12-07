import { z } from 'zod';
import { CASE_STATES } from '../codes';
import { isoDateSchema } from './registry';

const optText = (max: number) => z.string().trim().max(max).nullable().optional();
const code = z.string().trim().min(1).max(60);

/** Moves a case along its workflow (FR-ALR-04); the reason codes come from the reference lists. */
export const caseTransitionSchema = z.object({
  to: z.enum(CASE_STATES),
  note: optText(2000),
  outcomeCode: code.nullable().optional(),
  dismissReasonCode: code.nullable().optional(),
  version: z.number().int().positive(),
});
export type CaseTransitionInput = z.infer<typeof caseTransitionSchema>;

/** Snooze until a date (at most `alerts.max_snooze_days` ahead, checked on the server) with a reason. */
export const caseSnoozeSchema = z.object({
  until: isoDateSchema,
  reasonCode: code,
  note: optText(2000),
  version: z.number().int().positive(),
});
export type CaseSnoozeInput = z.infer<typeof caseSnoozeSchema>;

export const interventionInputSchema = z.object({
  typeCode: code,
  dueOn: isoDateSchema.nullable().optional(),
  notes: optText(2000),
  /** A follow-up assessment to schedule; the case moves to "Follow-up due" on that day. */
  followUpOn: isoDateSchema.nullable().optional(),
});
export type InterventionInput = z.infer<typeof interventionInputSchema>;

export const interventionPatchSchema = z.object({
  status: z.enum(['planned', 'done', 'cancelled']).optional(),
  notes: optText(2000),
  followUpOn: isoDateSchema.nullable().optional(),
  followUpResultId: z.uuid().nullable().optional(),
});
export type InterventionPatch = z.infer<typeof interventionPatchSchema>;

/** Was the alert useful (FR-ALR-08)? A reason is asked for when it was not. */
export const usefulnessSchema = z
  .object({ rating: z.enum(['useful', 'not_useful']), reason: optText(500) })
  .refine((u) => u.rating === 'useful' || !!u.reason, {
    path: ['reason'],
    message: 'Say why it was not useful',
  });
export type UsefulnessInput = z.infer<typeof usefulnessSchema>;

const ruleParams = z.record(z.string(), z.union([z.number(), z.string(), z.boolean()]));

export const alertRulePatchSchema = z.object({
  enabled: z.boolean().optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  params: ruleParams.optional(),
  deadlineDays: z.number().int().min(1).max(90).optional(),
  ownerRole: z.string().min(1).max(40).optional(),
  version: z.number().int().positive(),
});
export type AlertRulePatch = z.infer<typeof alertRulePatchSchema>;

/** Threshold-change simulation over the last quarter (FR-ALR-08). */
export const alertSimulationSchema = z.object({ params: ruleParams });

export const notificationPreferencesSchema = z.object({
  push: z.boolean(),
  sms: z.boolean(),
  /** WhatsApp needs an explicit opt-in; turning it off records an opt-out for the phone. */
  whatsapp: z.boolean(),
  digest: z.boolean(),
});
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;
