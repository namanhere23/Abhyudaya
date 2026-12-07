import { z } from 'zod';
import { CONSENT_METHODS, SEXES } from '../codes';
import { isoDateSchema, phoneSchema } from './registry';

const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters').max(1000);
const name = z.string().trim().min(2).max(120);

/** A coach's nomination (FR-TAL-02). */
export const nominationInputSchema = z.object({
  athleteId: z.uuid(),
  reason,
  evidence: z
    .object({ note: z.string().trim().max(1000).optional(), resultIds: z.array(z.uuid()).max(20).optional() })
    .optional(),
});
export type NominationInput = z.infer<typeof nominationInputSchema>;

export const WATCHLIST_ACTIONS = ['monitor', 'invite', 'not_now'] as const;
export type WatchlistAction = (typeof WATCHLIST_ACTIONS)[number];

/** A district review action, always with a reason (FR-TAL-03). */
export const reviewActionSchema = z.object({ action: z.enum(WATCHLIST_ACTIONS), reason });
export type ReviewActionInput = z.infer<typeof reviewActionSchema>;

/** A selection event and the criteria its candidate pool is built from (FR-TAL-04). */
export const selectionInputSchema = z
  .object({
    name,
    nameHi: z.string().trim().max(120).optional(),
    sportId: z.uuid(),
    ageMin: z.number().min(6).max(40),
    ageMax: z.number().min(6).max(40),
    sex: z.enum(SEXES).nullable().optional(),
    intake: z.number().int().min(1).max(500),
    closesOn: isoDateSchema.optional(),
    criteria: z
      .object({
        minSignal: z.number().min(0).max(100).optional(),
        districtIds: z.array(z.uuid()).max(100).optional(),
        /** Only athletes on the watchlist, nominated or invited to trials (otherwise every eligible athlete). */
        watchlistOnly: z.boolean().optional(),
      })
      .default({}),
  })
  .refine((v) => v.ageMax >= v.ageMin, {
    path: ['ageMax'],
    message: 'The upper age must not be below the lower',
  });
export type SelectionInput = z.infer<typeof selectionInputSchema>;

export const panelMemberInputSchema = z.object({
  userId: z.uuid(),
  /** Defaults to `talent.panel_access_days` from now; never later than that. */
  expiresOn: isoDateSchema.optional(),
});
export type PanelMemberInput = z.infer<typeof panelMemberInputSchema>;

export const SELECTION_DECISIONS = ['selected', 'waitlist', 'not_selected'] as const;
export type SelectionDecision = (typeof SELECTION_DECISIONS)[number];

/** A panel decision: every decision has a reason (FR-TAL-04). */
export const selectionDecisionSchema = z.object({ decision: z.enum(SELECTION_DECISIONS), reason });
export type SelectionDecisionInput = z.infer<typeof selectionDecisionSchema>;

export const trialScoresSchema = z.object({
  scores: z.record(z.string().min(1).max(60), z.number().finite()),
});

/** A trial (FR-ASM-09). */
export const trialInputSchema = z.object({
  name,
  nameHi: z.string().trim().max(120).optional(),
  sportId: z.uuid(),
  districtId: z.uuid().optional(),
  venue: z.string().trim().max(200).optional(),
  heldOn: isoDateSchema,
  batteryCode: z.string().trim().max(60).optional(),
});
export type TrialInput = z.infer<typeof trialInputSchema>;

/** A prospect: the minimum data needed to test and rank them, with how consent was taken. */
export const prospectInputSchema = z.object({
  name,
  nameHi: z.string().trim().max(120).optional(),
  dateOfBirth: isoDateSchema,
  sex: z.enum(SEXES),
  guardianPhone: phoneSchema.optional(),
  consentMethod: z.enum(CONSENT_METHODS),
  talentPoolOptIn: z.boolean().default(false),
});
export type ProspectInput = z.infer<typeof prospectInputSchema>;

export const prospectResultsSchema = z.object({
  results: z.record(z.string().min(1).max(60), z.number().finite()),
});
