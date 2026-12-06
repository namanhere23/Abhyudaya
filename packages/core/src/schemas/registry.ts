import { z } from 'zod';
import {
  CONSENT_METHODS,
  CONSENT_PURPOSES,
  EMPLOYMENT_TYPES,
  ENROLMENT_STATUSES,
  FACILITY_CONDITIONS,
  INSTITUTION_TYPES,
  SEXES,
} from '../codes';
import { isMinor } from '../time';

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
export const phoneSchema = z.string().regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number');
export const uuidSchema = z.uuid();

export const personNameSchema = z.object({
  nameEn: z.string().trim().min(1).max(120),
  nameHi: z.string().trim().max(120).optional().nullable(),
});

export const guardianInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  nameHi: z.string().trim().max(120).optional().nullable(),
  relationship: z.string().trim().min(1).max(40),
  phone: phoneSchema,
  isPrimary: z.boolean().default(true),
});
export type GuardianInput = z.infer<typeof guardianInputSchema>;

/**
 * A consent (FR-REG-08). Paper and digital consent are confirmed by a one-time code sent to the guardian's
 * (or adult athlete's) phone: `POST /consents/otp` returns `otpId`, the guardian reads out `otpCode`.
 */
export const consentInputSchema = z
  .object({
    noticeVersion: z.string().min(1),
    purposes: z.array(z.enum(CONSENT_PURPOSES)).min(1),
    method: z.enum(CONSENT_METHODS),
    otpId: uuidSchema.optional(),
    otpCode: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.method !== 'other_legal_basis' && (!v.otpId || !v.otpCode))
      ctx.addIssue({ code: 'custom', path: ['otpCode'], message: 'Enter the code sent to the guardian' });
  });

export const consentOtpRequestSchema = z.object({ phone: phoneSchema });
export type ConsentInput = z.infer<typeof consentInputSchema>;

export const duplicateOverrideSchema = z.object({
  reasonCode: z.string().min(1).max(60),
  note: z.string().trim().max(300).optional(),
});

export const athleteInputSchema = personNameSchema
  .extend({
    dateOfBirth: isoDateSchema,
    sex: z.enum(SEXES),
    institutionId: uuidSchema,
    sportId: uuidSchema,
    squadId: uuidSchema.optional().nullable(),
    phone: phoneSchema.optional().nullable(),
    email: z.email().optional().nullable(),
    photoUrl: z.string().max(500).optional().nullable(),
    homeDistrictId: uuidSchema.optional().nullable(),
    paraClassification: z.string().max(40).optional().nullable(),
    school: z.string().max(160).optional().nullable(),
    schoolClass: z.string().max(20).optional().nullable(),
    residential: z.boolean().default(false),
    heightCm: z.number().min(80).max(230).optional().nullable(),
    weightKg: z.number().min(15).max(200).optional().nullable(),
    externalIds: z.record(z.string(), z.string()).optional(),
    guardians: z.array(guardianInputSchema).default([]),
    /** Required: a consent, or null to record explicitly that none is held yet (FR-REG-01, FR-REG-08). */
    consent: consentInputSchema.nullable(),
    enrolledOn: isoDateSchema.optional(),
    /** Needed when duplicate detection finds candidates (FR-REG-03). */
    duplicateOverride: duplicateOverrideSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (isMinor(v.dateOfBirth) && v.guardians.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['guardians'], message: 'A guardian is required for athletes under 18' });
    }
  });
export type AthleteInput = z.infer<typeof athleteInputSchema>;

export const qualificationSchema = z.object({
  name: z.string().min(1).max(160),
  issuer: z.string().max(160).optional().nullable(),
  year: z.number().int().min(1950).max(2100).optional().nullable(),
  level: z.string().max(60).optional().nullable(),
  validUntil: isoDateSchema.optional().nullable(),
});

export const coachInputSchema = personNameSchema.extend({
  phone: phoneSchema,
  email: z.email().optional().nullable(),
  dateOfBirth: isoDateSchema.optional().nullable(),
  sex: z.enum(SEXES),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  experienceYears: z.number().int().min(0).max(60).default(0),
  institutionId: uuidSchema,
  sportIds: z.array(uuidSchema).min(1),
  qualifications: z.array(qualificationSchema).default([]),
  photoUrl: z.string().max(500).optional().nullable(),
  bio: z.string().max(1000).optional().nullable(),
  joinedOn: isoDateSchema.optional().nullable(),
  /** Also create a sign-in (mobile number + OTP) with a coach position at the institution. */
  createLogin: z.boolean().default(false),
});
export type CoachInput = z.infer<typeof coachInputSchema>;

export const facilityInputSchema = z.object({
  facilityTypeCode: z.string().min(1),
  count: z.number().int().min(0).default(1),
  condition: z.enum(FACILITY_CONDITIONS),
  lastInspectedOn: isoDateSchema.optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

export const institutionInputSchema = z.object({
  name: z.string().min(1).max(200),
  nameHi: z.string().max(200).optional().nullable(),
  type: z.enum(INSTITUTION_TYPES),
  districtId: uuidSchema,
  blockId: uuidSchema.optional().nullable(),
  address: z.string().max(400).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  sportIds: z.array(uuidSchema).default([]),
  capacity: z.number().int().min(0).optional().nullable(),
});
export type InstitutionInput = z.infer<typeof institutionInputSchema>;

export const squadInputSchema = z.object({
  institutionId: uuidSchema,
  sportId: uuidSchema,
  name: z.string().min(1).max(120),
  ageBand: z.string().max(20).optional().nullable(),
  coachIds: z.array(uuidSchema).default([]),
  timetable: z
    .array(
      z.object({
        weekday: z.number().int().min(0).max(6),
        start: z.string().regex(/^\d{2}:\d{2}$/),
        minutes: z.number().int().min(5).max(480),
      }),
    )
    .default([]),
});
export type SquadInput = z.infer<typeof squadInputSchema>;

export const enrolmentChangeSchema = z.object({
  status: z.enum(ENROLMENT_STATUSES),
  reasonCode: z.string().max(60).optional().nullable(),
  effectiveOn: isoDateSchema,
  toInstitutionId: uuidSchema.optional().nullable(),
  toSquadId: uuidSchema.optional().nullable(),
});

/** Profile edits; enrolment, guardians and consent change through their own endpoints. */
export const athleteUpdateSchema = z.object({
  version: z.number().int().min(1),
  nameEn: z.string().trim().min(1).max(120).optional(),
  nameHi: z.string().trim().max(120).nullable().optional(),
  dateOfBirth: isoDateSchema.optional(),
  sex: z.enum(SEXES).optional(),
  phone: phoneSchema.nullable().optional(),
  email: z.email().nullable().optional(),
  photoUrl: z.string().max(500).nullable().optional(),
  homeDistrictId: uuidSchema.nullable().optional(),
  paraClassification: z.string().max(40).nullable().optional(),
  school: z.string().max(160).nullable().optional(),
  schoolClass: z.string().max(20).nullable().optional(),
  externalIds: z.record(z.string(), z.string()).optional(),
});
export type AthleteUpdate = z.infer<typeof athleteUpdateSchema>;

export const coachUpdateSchema = z.object({
  version: z.number().int().min(1),
  nameEn: z.string().trim().min(1).max(120).optional(),
  nameHi: z.string().trim().max(120).nullable().optional(),
  phone: phoneSchema.optional(),
  email: z.email().nullable().optional(),
  dateOfBirth: isoDateSchema.nullable().optional(),
  sex: z.enum(SEXES).optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  experienceYears: z.number().int().min(0).max(60).optional(),
  institutionId: uuidSchema.optional(),
  sportIds: z.array(uuidSchema).min(1).optional(),
  qualifications: z.array(qualificationSchema).optional(),
  photoUrl: z.string().max(500).nullable().optional(),
  bio: z.string().max(1000).nullable().optional(),
  active: z.boolean().optional(),
});
export type CoachUpdate = z.infer<typeof coachUpdateSchema>;

export const institutionUpdateSchema = institutionInputSchema.partial().extend({
  version: z.number().int().min(1),
  defaultPresent: z.boolean().optional(),
  active: z.boolean().optional(),
});
export type InstitutionUpdate = z.infer<typeof institutionUpdateSchema>;

export const facilityInventorySchema = z.object({ items: z.array(facilityInputSchema).max(200) });

export const squadUpdateSchema = squadInputSchema
  .omit({ institutionId: true, coachIds: true })
  .partial()
  .extend({ version: z.number().int().min(1), active: z.boolean().optional() });
export type SquadUpdate = z.infer<typeof squadUpdateSchema>;

/** Effective-dated coach assignment to a squad (FR-REG-06). */
export const squadAssignmentSchema = z.object({
  coachId: uuidSchema,
  role: z.enum(['head', 'assistant']).default('head'),
  validFrom: isoDateSchema,
});
export const assignmentEndSchema = z.object({ validTo: isoDateSchema });

export const enrolmentCreateSchema = z.object({
  institutionId: uuidSchema,
  sportId: uuidSchema,
  squadId: uuidSchema.nullable().optional(),
  isPrimary: z.boolean().default(true),
  residential: z.boolean().default(false),
  startOn: isoDateSchema,
});
export type EnrolmentCreate = z.infer<typeof enrolmentCreateSchema>;
export type EnrolmentChange = z.infer<typeof enrolmentChangeSchema>;

export const consentWithdrawSchema = z.object({
  purposes: z.array(z.enum(CONSENT_PURPOSES)).min(1),
  note: z.string().trim().max(300).optional(),
});

export const mergeSchema = z.object({
  intoAthleteId: uuidSchema,
  note: z.string().trim().max(300).optional(),
});
