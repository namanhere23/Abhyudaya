import type {
  AthleteInput,
  AthleteUpdate,
  CoachInput,
  CoachUpdate,
  ConsentInput,
  ConsentMethod,
  ConsentPurpose,
  EmploymentType,
  EnrolmentChange,
  EnrolmentCreate,
  EnrolmentStatus,
  FacilityCondition,
  GuardianInput,
  InstitutionInput,
  InstitutionType,
  InstitutionUpdate,
  Sex,
  SquadInput,
  SquadUpdate,
} from '@khel/core';
import type { ApiClient } from './index';

/* ---------------------------------- shapes ---------------------------------- */

export type ConsentStatus = 'none' | 'core' | 'full' | 'withdrawn';
export type AthleteStatus = 'active' | 'exited' | 'merged';
export interface Page<T> {
  items: T[];
  total: number;
  nextCursor: string | null;
}

export interface RegistryLookups {
  sports: { id: string; code: string; name: string; nameHi: string; category: string }[];
  divisions: { id: string; name: string; nameHi: string | null }[];
  districts: {
    id: string;
    name: string;
    nameHi: string | null;
    lgdCode: string | null;
    divisionId: string;
  }[];
  blocks: { id: string; name: string; nameHi: string | null; districtId: string }[];
  facilityTypes: { code: string; name: string; nameHi: string; category: string }[];
  reasonCodes: Record<string, { code: string; labelEn: string; labelHi: string }[]>;
  consentNotice: { version: string; titleEn: string; titleHi: string; bodyEn: string; bodyHi: string } | null;
  institutionTypes: InstitutionType[];
  employmentTypes: EmploymentType[];
  facilityConditions: FacilityCondition[];
  consentPurposes: ConsentPurpose[];
  consentMethods: ConsentMethod[];
}

export interface AthleteRow {
  id: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  dateOfBirth: string;
  sex: Sex;
  status: AthleteStatus;
  consentStatus: ConsentStatus;
  institutionId: string | null;
  institutionName: string | null;
  sportId: string | null;
  sportName: string | null;
  sportNameHi: string | null;
  squadName: string | null;
}

export interface EnrolmentRow {
  id: string;
  institutionId: string;
  institutionName: string;
  institutionNameHi: string | null;
  sportId: string;
  sportName: string;
  sportNameHi: string;
  squadId: string | null;
  squadName: string | null;
  isPrimary: boolean;
  residential: boolean;
  status: EnrolmentStatus;
  startOn: string;
  endOn: string | null;
  exitReasonCode: string | null;
  transferredToId: string | null;
}

export interface GuardianRow {
  id: string;
  name: string;
  nameHi?: string | null;
  relationship: string;
  phone: string | null;
  isPrimary: boolean;
}

export interface ConsentRow {
  id: string;
  noticeVersion: string;
  purposes: ConsentPurpose[];
  withdrawnPurposes: ConsentPurpose[];
  method: ConsentMethod;
  givenAt: string;
  withdrawnAt: string | null;
  otpVerifiedAt: string | null;
  guardianName: string | null;
}

export interface AthleteDetail extends Omit<
  AthleteRow,
  'institutionId' | 'institutionName' | 'sportId' | 'sportName' | 'sportNameHi' | 'squadName'
> {
  consentPurposes: ConsentPurpose[];
  version: number;
  phone?: string | null;
  email?: string | null;
  photoUrl?: string | null;
  homeDistrictId?: string | null;
  paraClassification?: string | null;
  school?: string | null;
  schoolClass?: string | null;
  externalIds?: Record<string, string>;
  maskedFields?: string[];
  mergedIntoId?: string | null;
  guardians: GuardianRow[];
  enrolments: EnrolmentRow[];
  consents: ConsentRow[];
  qrPayload: string;
  journeyUrl?: string;
}

export interface DuplicateCandidate {
  athleteId: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  birthYear: number;
  sex: Sex;
  institutionName: string | null;
  districtName: string | null;
  score: number;
  reasons: string[];
  inScope: boolean;
}

export interface InstitutionRow {
  id: string;
  humanId: string;
  name: string;
  nameHi: string | null;
  type: InstitutionType;
  districtId: string;
  districtName: string;
  districtNameHi: string | null;
  active: boolean;
  athleteCount: number;
  coachCount: number;
  sportCodes: string[];
  facilityIndex: number | null;
}

export interface FacilityIndexLine {
  facilityTypeCode: string;
  weight: number;
  required: number;
  available: number;
  conditionScore: number;
  score: number;
}

/** Institution profile: the list's mean Facility Index is replaced by one line set per sport. */
export interface InstitutionProfile extends Omit<InstitutionRow, 'facilityIndex'> {
  version: number;
  blockId?: string | null;
  address?: string | null;
  capacity?: number | null;
  sportIds: string[];
  facilityIndex: {
    sportId: string;
    sportCode: string;
    index: number | null;
    missing: string[];
    lines: FacilityIndexLine[];
  }[];
  facilities: {
    id: string;
    facilityTypeCode: string;
    name: string;
    nameHi: string;
    count: number;
    condition: FacilityCondition;
    lastInspectedOn: string | null;
    notes: string | null;
  }[];
  squads: { id: string; name: string; athleteCount: number; sportName?: string; sportNameHi?: string }[];
}

export interface CoachRow {
  id: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  sex: Sex;
  employmentType: EmploymentType;
  experienceYears: number;
  active: boolean;
  institutionId: string;
  institutionName: string;
  sportNames: string[];
  squadCount: number;
  qualifications: string[];
}

export interface CoachDetail {
  id: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  phone: string;
  email: string | null;
  dateOfBirth: string | null;
  sex: Sex;
  employmentType: EmploymentType;
  experienceYears: number;
  institutionId: string;
  institutionName: string;
  institutionNameHi: string | null;
  bio: string | null;
  active: boolean;
  joinedOn: string | null;
  hasLogin: boolean;
  version: number;
  sports: { id: string; name: string; nameHi: string }[];
  qualifications: {
    name: string;
    issuer: string | null;
    year: number | null;
    level: string | null;
    validUntil: string | null;
  }[];
  assignments: {
    id: string;
    squadId: string;
    squadName: string;
    institutionName: string;
    role: 'head' | 'assistant';
    validFrom: string;
    validTo: string | null;
  }[];
  qrPayload: string;
  journeyUrl?: string;
}

export interface SquadRow {
  id: string;
  name: string;
  institutionId: string;
  institutionName: string;
  sportId: string;
  sportName: string;
  sportNameHi: string;
  ageBand: string | null;
  active: boolean;
  athleteCount: number;
  coachNames: string[];
}

export interface SquadDetail extends Omit<SquadRow, 'athleteCount' | 'coachNames'> {
  version: number;
  timetable: { weekday: number; start: string; minutes: number }[];
  assignments: {
    id: string;
    coachId: string;
    coachName: string;
    coachNameHi: string | null;
    coachHumanId: string;
    role: 'head' | 'assistant';
    validFrom: string;
    validTo: string | null;
    current: boolean;
  }[];
  athletes: {
    id: string;
    humanId: string;
    nameEn: string;
    nameHi: string | null;
    dateOfBirth: string;
    sex: Sex;
    consentStatus: ConsentStatus;
    startOn: string;
  }[];
}

export const IMPORT_KINDS = ['athletes', 'guardians', 'enrolments', 'coaches', 'squads', 'results'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export interface ImportReport {
  kind: ImportKind;
  total: number;
  valid: number;
  invalidRows: number;
  missingColumns: string[];
  unknownColumns: string[];
  errors: {
    row: number;
    column: string;
    code: string;
    params?: Record<string, string | number>;
    message: string;
    messageHi: string;
  }[];
  truncated: boolean;
}
export interface ImportResult {
  kind: ImportKind;
  created: number;
  skipped: number;
  records: { row: number; id: string; humanId?: string }[];
}

export interface AthleteQuery {
  q?: string;
  sportId?: string;
  institutionId?: string;
  districtId?: string;
  squadId?: string;
  coachId?: string;
  sex?: Sex;
  ageMin?: number;
  ageMax?: number;
  status?: AthleteStatus;
  consent?: ConsentStatus;
  limit?: number;
  cursor?: string;
}

export interface CoachQuery {
  q?: string;
  sportId?: string;
  districtId?: string;
  institutionId?: string;
  qualification?: string;
  employmentType?: EmploymentType;
  experienceMin?: number;
  /** Officials only: latest shared coach development category. */
  category?: 'above' | 'as_expected' | 'below' | 'insufficient';
  active?: boolean;
  limit?: number;
  cursor?: string;
}

/** A file read in the browser or on the phone, sent as base64 JSON (no multipart needed). */
export interface UploadFile {
  filename: string;
  contentBase64: string;
}

type Q = Record<string, string | number | boolean | undefined | null>;

/* ---------------------------------- calls ---------------------------------- */

export type CorrectionStatus = 'pending' | 'approved' | 'rejected';
export interface ProfileCorrection {
  id: string;
  athleteId: string;
  athleteHumanId: string;
  athleteName: string;
  athleteNameHi: string | null;
  /** Column name, e.g. date_of_birth (label: corrections.fields.<field>). */
  field: string;
  oldValue: string | null;
  newValue: string;
  status: CorrectionStatus;
  decisionReason: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export function registryApi(c: ApiClient) {
  return {
    lookups: () => c.get<RegistryLookups>('/registry/lookups'),

    athletes: {
      list: (q: AthleteQuery = {}) => c.get<Page<AthleteRow>>('/athletes', q as Q),
      get: (id: string) => c.get<AthleteDetail>(`/athletes/${id}`),
      create: (input: AthleteInput, idempotencyKey?: string) =>
        c.post<{ id: string; humanId: string }>('/athletes', input, { idempotencyKey }),
      update: (id: string, patch: AthleteUpdate) =>
        c.patch<{ id: string; version: number }>(`/athletes/${id}`, patch),
      duplicates: (input: {
        nameEn: string;
        nameHi?: string | null;
        dateOfBirth: string;
        sex: Sex;
        institutionId: string;
        phone?: string | null;
        guardians?: { phone: string }[];
      }) => c.post<{ candidates: DuplicateCandidate[] }>('/athletes/duplicates', input),
      byQr: (payload: string) => c.get<{ id: string; humanId: string; journeyUrl: string }>('/athletes/by-qr', { payload }),
      cardSvg: (id: string) =>
        c.download(`/athletes/${id}/card.svg`).then((b) => new TextDecoder().decode(b)),
      addGuardian: (id: string, g: GuardianInput) => c.post<{ id: string }>(`/athletes/${id}/guardians`, g),
      updateGuardian: (id: string, guardianId: string, g: GuardianInput) =>
        c.put<{ id: string }>(`/athletes/${id}/guardians/${guardianId}`, g),
      removeGuardian: (id: string, guardianId: string) =>
        c.delete<void>(`/athletes/${id}/guardians/${guardianId}`),
      addEnrolment: (id: string, e: EnrolmentCreate) =>
        c.post<{ id: string }>(`/athletes/${id}/enrolments`, e),
      changeEnrolment: (enrolmentId: string, change: EnrolmentChange) =>
        c.post<{ athleteId: string; enrolmentId: string }>(`/enrolments/${enrolmentId}/change`, change),
      sendConsentOtp: (phone: string, athleteName: string, lang: 'en' | 'hi') =>
        c.post<{ otpId: string; expiresIn: number; demoCode?: string }>('/consents/otp', {
          phone,
          athleteName,
          lang,
        }),
      recordConsent: (id: string, consent: ConsentInput) =>
        c.post<{ id: string }>(`/athletes/${id}/consents`, consent),
      withdrawConsent: (id: string, purposes: ConsentPurpose[], note?: string) =>
        c.post<{ purposes: ConsentPurpose[] }>(`/athletes/${id}/consents/withdraw`, { purposes, note }),
      merge: (id: string, intoAthleteId: string, note?: string) =>
        c.post<{ id: string }>(`/athletes/${id}/merge`, { intoAthleteId, note }),
    },

    institutions: {
      list: (
        q: {
          q?: string;
          districtId?: string;
          type?: InstitutionType;
          sportId?: string;
          limit?: number;
          cursor?: string;
        } = {},
      ) => c.get<Page<InstitutionRow>>('/institutions', q as Q),
      get: (id: string) => c.get<InstitutionProfile>(`/institutions/${id}`),
      create: (input: InstitutionInput) => c.post<{ id: string; humanId: string }>('/institutions', input),
      update: (id: string, patch: InstitutionUpdate) =>
        c.patch<{ id: string; version: number }>(`/institutions/${id}`, patch),
      setFacilities: (
        id: string,
        items: {
          facilityTypeCode: string;
          count: number;
          condition: FacilityCondition;
          lastInspectedOn?: string | null;
          notes?: string | null;
        }[],
      ) => c.put<InstitutionProfile>(`/institutions/${id}/facilities`, { items }),
    },

    coaches: {
      byQr: (payload: string) => c.get<{ id: string; humanId: string; journeyUrl: string }>('/coaches/by-qr', { payload }),
      list: (q: CoachQuery = {}) => c.get<Page<CoachRow>>('/coaches', q as Q),
      get: (id: string) => c.get<CoachDetail>(`/coaches/${id}`),
      create: (input: CoachInput) => c.post<{ id: string; humanId: string }>('/coaches', input),
      update: (id: string, patch: CoachUpdate) =>
        c.patch<{ id: string; version: number }>(`/coaches/${id}`, patch),
      cardSvg: (id: string) => c.download(`/coaches/${id}/card.svg`).then((b) => new TextDecoder().decode(b)),
    },

    squads: {
      list: (q: { institutionId?: string; sportId?: string; coachId?: string; active?: boolean } = {}) =>
        c.get<SquadRow[]>('/squads', q as Q),
      get: (id: string) => c.get<SquadDetail>(`/squads/${id}`),
      create: (input: SquadInput) => c.post<{ id: string }>('/squads', input),
      update: (id: string, patch: SquadUpdate) =>
        c.patch<{ id: string; version: number }>(`/squads/${id}`, patch),
      assign: (id: string, a: { coachId: string; role: 'head' | 'assistant'; validFrom: string }) =>
        c.post<{ id: string }>(`/squads/${id}/coaches`, a),
      endAssignment: (id: string, assignmentId: string, validTo: string) =>
        c.post<{ id: string }>(`/squads/${id}/coaches/${assignmentId}/end`, { validTo }),
    },

    import: {
      template: (kind: ImportKind, format: 'csv' | 'xlsx' = 'xlsx') =>
        c.download(`/registry/import/${kind}/template`, { format }),
      dryRun: (kind: ImportKind, file: UploadFile) =>
        c.post<ImportReport>(`/registry/import/${kind}/dry-run`, file),
      commit: (kind: ImportKind, file: UploadFile, acceptPartial: boolean) =>
        c.post<ImportResult>(`/registry/import/${kind}/commit`, { ...file, acceptPartial }),
    },

    /** Profile corrections (FR-REG-10): athletes and guardians ask, the institution head decides. */
    corrections: {
      fields: () => c.get<string[]>('/corrections/fields'),
      request: (athleteId: string, field: string, newValue: string) =>
        c.post<{ id: string; status: CorrectionStatus }>(`/athletes/${athleteId}/corrections`, {
          field,
          newValue,
        }),
      list: (q: { status?: CorrectionStatus; athleteId?: string } = {}) =>
        c.get<ProfileCorrection[]>('/corrections', q),
      decide: (id: string, approve: boolean, reason?: string) =>
        c.post<{ id: string; status: CorrectionStatus }>(`/corrections/${id}/decision`, { approve, reason }),
    },
  };
}
export type RegistryApi = ReturnType<typeof registryApi>;
