import { z } from 'zod';
import { MEASUREMENT_METHODS, SEXES } from '../codes';
import { isoDateSchema } from './registry';

const plausibilityBandSchema = z
  .object({
    sex: z.array(z.enum(SEXES)).optional(),
    ageMin: z.number().min(0).max(99),
    ageMax: z.number().min(0).max(120),
    min: z.number().finite(),
    max: z.number().finite(),
  })
  .refine((b) => b.ageMax > b.ageMin, { message: 'The age range must end after it starts', path: ['ageMax'] })
  .refine((b) => b.max > b.min, { message: 'The upper limit must be above the lower limit', path: ['max'] });

/**
 * A test definition (FR-ASM-01). Saving one creates a new version; results keep the version they were
 * measured with, so history is never rescored by an edit.
 */
export const testVersionInputSchema = z
  .object({
    nameEn: z.string().trim().min(2).max(120),
    nameHi: z.string().trim().min(2).max(120),
    quality: z.string().trim().min(2).max(60),
    unit: z.string().trim().min(1).max(20),
    direction: z.enum(['higher', 'lower']),
    decimals: z.number().int().min(0).max(3),
    protocolEn: z.string().trim().min(10).max(4000),
    protocolHi: z.string().trim().min(10).max(4000),
    equipment: z.string().trim().max(300).nullable().optional(),
    attempts: z.number().int().min(1).max(10),
    scoringRule: z.enum(['best', 'mean', 'last']),
    plausibility: z.array(plausibilityBandSchema).max(40),
    typicalError: z.number().positive(),
    minAge: z.number().min(0).max(99),
    maxAge: z.number().min(0).max(120),
    sportCodes: z.array(z.string().trim().min(1).max(40)).max(60),
    methods: z.array(z.enum(MEASUREMENT_METHODS)).min(1),
    isGrowth: z.boolean().default(false),
    /** Why the definition changed (kept in the audit trail). */
    reason: z.string().trim().min(3).max(500),
  })
  .refine((t) => t.maxAge > t.minAge, {
    message: 'The age range must end after it starts',
    path: ['maxAge'],
  });
export type TestVersionInput = z.infer<typeof testVersionInputSchema>;

export const assessmentEventInputSchema = z.object({
  /** Client-made id, so a retried create does not make two events. */
  id: z.uuid(),
  institutionId: z.uuid(),
  /** The squad being tested; without one, every athlete enrolled at the institution in your scope. */
  squadId: z.uuid().nullable().optional(),
  /** A fixed battery for everyone; without one, each athlete gets the battery for their age, sex and sport. */
  batteryId: z.uuid().nullable().optional(),
  name: z.string().trim().max(120).nullable().optional(),
  scheduledOn: isoDateSchema,
  surface: z.string().trim().max(60).nullable().optional(),
  indoor: z.boolean().nullable().optional(),
  temperatureC: z.number().min(-10).max(55).nullable().optional(),
  timingMethod: z.enum(MEASUREMENT_METHODS).nullable().optional(),
});
export type AssessmentEventInput = z.infer<typeof assessmentEventInputSchema>;

export const assessmentEventUpdateSchema = assessmentEventInputSchema
  .omit({ id: true, institutionId: true, squadId: true })
  .partial()
  .extend({ heldOn: isoDateSchema.nullable().optional(), version: z.number().int().min(1) });

/** Moves an event along planned → in progress → submitted → locked; reopen sends a submitted event back. */
export const assessmentEventActionSchema = z.object({
  action: z.enum(['start', 'submit', 'lock', 'reopen']),
});

export const resultVerificationSchema = z.object({
  decision: z.enum(['verified', 'rejected']),
  note: z.string().trim().max(500).nullable().optional(),
});

export const EVIDENCE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
/** Largest evidence file accepted, in bytes (a phone photo after the app's resize, or a scanned sheet). */
export const EVIDENCE_MAX_BYTES = 4 * 1024 * 1024;

export const evidenceUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(EVIDENCE_MIME_TYPES),
  /** The file, base64-encoded. */
  dataBase64: z
    .string()
    .min(4)
    .max(Math.ceil((EVIDENCE_MAX_BYTES * 4) / 3) + 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Not base64'),
});
