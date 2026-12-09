import { z } from 'zod';
import {
  CONSENT_METHODS,
  CONSENT_PURPOSES,
  EMPLOYMENT_TYPES,
  ENROLMENT_STATUSES,
  FACILITY_CONDITIONS,
  INSTITUTION_TYPES,
  SEXES,
} from '@khel/core';

/** Response shapes for the registry API (OpenAPI 3.1). Detail objects list their main fields. */

const page = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.number().int(), nextCursor: z.string().nullable() });

export const listLimit = z.coerce.number().int().min(1).max(200).default(50);
export const optionalUuid = z.uuid().optional();
const consentStatus = z.enum(['none', 'core', 'full', 'withdrawn']);

export const lookupsSchema = z.object({
  sports: z.array(
    z.object({ id: z.uuid(), code: z.string(), name: z.string(), nameHi: z.string(), category: z.string() }),
  ),
  divisions: z.array(z.object({ id: z.uuid(), name: z.string(), nameHi: z.string().nullable() })),
  districts: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      nameHi: z.string().nullable(),
      lgdCode: z.string().nullable(),
      divisionId: z.uuid(),
    }),
  ),
  blocks: z.array(
    z.object({ id: z.uuid(), name: z.string(), nameHi: z.string().nullable(), districtId: z.uuid() }),
  ),
  facilityTypes: z.array(
    z.object({ code: z.string(), name: z.string(), nameHi: z.string(), category: z.string() }),
  ),
  reasonCodes: z.record(
    z.string(),
    z.array(z.object({ code: z.string(), labelEn: z.string(), labelHi: z.string() })),
  ),
  consentNotice: z
    .object({
      version: z.string(),
      titleEn: z.string(),
      titleHi: z.string(),
      bodyEn: z.string(),
      bodyHi: z.string(),
    })
    .nullable(),
  institutionTypes: z.array(z.enum(INSTITUTION_TYPES)),
  employmentTypes: z.array(z.enum(EMPLOYMENT_TYPES)),
  facilityConditions: z.array(z.enum(FACILITY_CONDITIONS)),
  consentPurposes: z.array(z.enum(CONSENT_PURPOSES)),
  consentMethods: z.array(z.enum(CONSENT_METHODS)),
});

export const institutionRow = z.object({
  id: z.uuid(),
  humanId: z.string(),
  name: z.string(),
  nameHi: z.string().nullable(),
  type: z.enum(INSTITUTION_TYPES),
  districtId: z.uuid(),
  districtName: z.string(),
  districtNameHi: z.string().nullable(),
  active: z.boolean(),
  athleteCount: z.number().int(),
  coachCount: z.number().int(),
  sportCodes: z.array(z.string()),
  facilityIndex: z.number().nullable(),
});
export const institutionPage = page(institutionRow);

const facilityIndexLine = z.object({
  facilityTypeCode: z.string(),
  weight: z.number(),
  required: z.number(),
  available: z.number(),
  conditionScore: z.number(),
  score: z.number(),
});
export const institutionDetail = z.looseObject({
  id: z.uuid(),
  humanId: z.string(),
  name: z.string(),
  type: z.enum(INSTITUTION_TYPES),
  version: z.number().int(),
  sportIds: z.array(z.uuid()),
  facilityIndex: z.array(
    z.object({
      sportId: z.uuid(),
      sportCode: z.string(),
      index: z.number().nullable(),
      missing: z.array(z.string()),
      lines: z.array(facilityIndexLine),
    }),
  ),
  facilities: z.array(
    z.object({
      id: z.uuid(),
      facilityTypeCode: z.string(),
      name: z.string(),
      nameHi: z.string(),
      count: z.number().int(),
      condition: z.enum(FACILITY_CONDITIONS),
      lastInspectedOn: z.string().nullable(),
      notes: z.string().nullable(),
    }),
  ),
  squads: z.array(z.looseObject({ id: z.uuid(), name: z.string(), athleteCount: z.number().int() })),
});

export const athleteRow = z.object({
  id: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  dateOfBirth: z.string(),
  sex: z.enum(SEXES),
  status: z.enum(['active', 'exited', 'merged']),
  consentStatus,
  institutionId: z.uuid().nullable(),
  institutionName: z.string().nullable(),
  sportId: z.uuid().nullable(),
  sportName: z.string().nullable(),
  sportNameHi: z.string().nullable(),
  squadName: z.string().nullable(),
});
export const athletePage = page(athleteRow);

export const enrolmentRow = z.object({
  id: z.uuid(),
  institutionId: z.uuid(),
  institutionName: z.string(),
  institutionNameHi: z.string().nullable(),
  sportId: z.uuid(),
  sportName: z.string(),
  sportNameHi: z.string(),
  squadId: z.uuid().nullable(),
  squadName: z.string().nullable(),
  isPrimary: z.boolean(),
  residential: z.boolean(),
  status: z.enum(ENROLMENT_STATUSES),
  startOn: z.string(),
  endOn: z.string().nullable(),
  exitReasonCode: z.string().nullable(),
  transferredToId: z.uuid().nullable(),
});

export const athleteDetail = z.looseObject({
  id: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  dateOfBirth: z.string(),
  sex: z.enum(SEXES),
  status: z.enum(['active', 'exited', 'merged']),
  consentStatus,
  consentPurposes: z.array(z.enum(CONSENT_PURPOSES)),
  version: z.number().int(),
  maskedFields: z.array(z.string()).optional(),
  guardians: z.array(
    z.looseObject({
      id: z.uuid(),
      name: z.string(),
      relationship: z.string(),
      phone: z.string().nullable(),
      isPrimary: z.boolean(),
    }),
  ),
  enrolments: z.array(enrolmentRow),
  consents: z.array(
    z.object({
      id: z.uuid(),
      noticeVersion: z.string(),
      purposes: z.array(z.enum(CONSENT_PURPOSES)),
      withdrawnPurposes: z.array(z.enum(CONSENT_PURPOSES)),
      method: z.enum(CONSENT_METHODS),
      givenAt: z.date(),
      withdrawnAt: z.date().nullable(),
      otpVerifiedAt: z.date().nullable(),
      guardianName: z.string().nullable(),
    }),
  ),
  qrPayload: z.string(),
  journeyUrl: z.url(),
});

export const duplicateCandidate = z.object({
  athleteId: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  birthYear: z.number().int(),
  sex: z.enum(SEXES),
  institutionName: z.string().nullable(),
  districtName: z.string().nullable(),
  score: z.number(),
  reasons: z.array(z.string()),
  inScope: z.boolean(),
});

export const coachRow = z.object({
  id: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  sex: z.enum(SEXES),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  experienceYears: z.number().int(),
  active: z.boolean(),
  institutionId: z.uuid(),
  institutionName: z.string(),
  sportNames: z.array(z.string()),
  squadCount: z.number().int(),
  qualifications: z.array(z.string()),
});
export const coachPage = page(coachRow);

export const coachDetail = z.looseObject({
  id: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  version: z.number().int(),
  hasLogin: z.boolean(),
  sports: z.array(z.object({ id: z.uuid(), name: z.string(), nameHi: z.string() })),
  qualifications: z.array(z.looseObject({ name: z.string() })),
  assignments: z.array(
    z.object({
      id: z.uuid(),
      squadId: z.uuid(),
      squadName: z.string(),
      institutionName: z.string(),
      role: z.enum(['head', 'assistant']),
      validFrom: z.string(),
      validTo: z.string().nullable(),
    }),
  ),
  qrPayload: z.string(),
  journeyUrl: z.url(),
});

export const squadRow = z.object({
  id: z.uuid(),
  name: z.string(),
  institutionId: z.uuid(),
  institutionName: z.string(),
  sportId: z.uuid(),
  sportName: z.string(),
  sportNameHi: z.string(),
  ageBand: z.string().nullable(),
  active: z.boolean(),
  athleteCount: z.number().int(),
  coachNames: z.array(z.string()),
});

export const squadDetail = z.looseObject({
  id: z.uuid(),
  name: z.string(),
  version: z.number().int(),
  timetable: z.array(z.object({ weekday: z.number().int(), start: z.string(), minutes: z.number().int() })),
  assignments: z.array(
    z.object({
      id: z.uuid(),
      coachId: z.uuid(),
      coachName: z.string(),
      coachNameHi: z.string().nullable(),
      coachHumanId: z.string(),
      role: z.enum(['head', 'assistant']),
      validFrom: z.string(),
      validTo: z.string().nullable(),
      current: z.boolean(),
    }),
  ),
  athletes: z.array(z.looseObject({ id: z.uuid(), humanId: z.string(), nameEn: z.string() })),
});

export const idResponse = z.object({ id: z.uuid() });
export const createdResponse = z.object({ id: z.uuid(), humanId: z.string() });
