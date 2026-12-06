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

export const consentInputSchema = z.object({
  noticeVersion: z.string().min(1),
  purposes: z.array(z.enum(CONSENT_PURPOSES)).min(1),
  method: z.enum(CONSENT_METHODS),
  guardianOtpVerified: z.boolean().default(false),
});
export type ConsentInput = z.infer<typeof consentInputSchema>;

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
    consent: consentInputSchema.optional().nullable(),
    duplicateOverrideReason: z.string().max(300).optional(),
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
