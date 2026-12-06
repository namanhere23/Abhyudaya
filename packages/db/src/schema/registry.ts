import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  ConsentMethod,
  ConsentPurpose,
  EmploymentType,
  EnrolmentStatus,
  FacilityCondition,
  InstitutionType,
  Sex,
} from '@khel/core';
import { isDemo, pk, syncColumns, timestamps, ts } from './_common';
import { blocks, districts } from './geo';
import { users } from './identity';

/** Never-reset sequences behind the permanent human IDs (FR-REG-02). */
export const athleteIdSeq = pgSequence('athlete_human_id_seq', { startWith: 1, increment: 1 });
export const coachIdSeq = pgSequence('coach_human_id_seq', { startWith: 1, increment: 1 });
export const institutionIdSeq = pgSequence('institution_human_id_seq', { startWith: 1, increment: 1 });

export const sports = pgTable('sports', {
  id: pk(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameHi: text('name_hi').notNull(),
  category: text('category').notNull(),
  /** Age-group cut-off month-day for relative age (PRD §15.7). */
  ageCutoff: text('age_cutoff').notNull().default('01-01'),
  isPriority: boolean('is_priority').notNull().default(false),
  headToHead: boolean('head_to_head').notNull().default(false),
  icon: text('icon'),
  active: boolean('active').notNull().default(true),
  ...timestamps,
});

/** Competition events within a sport (e.g. athletics 100 m), with unit and direction. */
export const sportEvents = pgTable('sport_events', {
  id: pk(),
  sportId: uuid('sport_id')
    .notNull()
    .references(() => sports.id),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameHi: text('name_hi').notNull(),
  unit: text('unit').notNull(),
  direction: text('direction').$type<'higher' | 'lower'>().notNull(),
  disciplineGroup: text('discipline_group'),
  /** Maps the event to the assessment test it is closest to, for "distance to record" insights. */
  relatedTestCode: text('related_test_code'),
  ...timestamps,
});

export const institutions = pgTable(
  'institutions',
  {
    id: pk(),
    humanId: text('human_id').notNull().unique(),
    name: text('name').notNull(),
    nameHi: text('name_hi'),
    type: text('type').$type<InstitutionType>().notNull(),
    districtId: uuid('district_id')
      .notNull()
      .references(() => districts.id),
    blockId: uuid('block_id').references(() => blocks.id),
    address: text('address'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    capacity: integer('capacity'),
    defaultPresent: boolean('default_present').notNull().default(true),
    active: boolean('active').notNull().default(true),
    isDemo: isDemo(),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('institutions_district_idx').on(t.districtId)],
);

export const institutionSports = pgTable(
  'institution_sports',
  {
    id: pk(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id),
  },
  (t) => [uniqueIndex('inst_sport_unique').on(t.institutionId, t.sportId)],
);

export const facilityTypes = pgTable('facility_types', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  nameHi: text('name_hi').notNull(),
  category: text('category').notNull(),
  ...timestamps,
});

export const facilities = pgTable(
  'facilities',
  {
    id: pk(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    facilityTypeCode: text('facility_type_code')
      .notNull()
      .references(() => facilityTypes.code),
    count: integer('count').notNull().default(1),
    condition: text('condition').$type<FacilityCondition>().notNull(),
    lastInspectedOn: date('last_inspected_on', { mode: 'string' }),
    notes: text('notes'),
    ...timestamps,
  },
  (t) => [index('facilities_institution_id_idx').on(t.institutionId)],
);

export const facilityInspections = pgTable(
  'facility_inspections',
  {
    id: pk(),
    facilityId: uuid('facility_id')
      .notNull()
      .references(() => facilities.id, { onDelete: 'cascade' }),
    inspectedOn: date('inspected_on', { mode: 'string' }).notNull(),
    condition: text('condition').$type<FacilityCondition>().notNull(),
    inspectorUserId: uuid('inspector_user_id'),
    notes: text('notes'),
    ...timestamps,
  },
  (t) => [index('facility_inspections_facility_id_idx').on(t.facilityId)],
);

/** Facility Index configuration (PRD §15.9): required facilities and weights per sport. */
export const facilityRequirements = pgTable(
  'facility_requirements',
  {
    id: pk(),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id),
    facilityTypeCode: text('facility_type_code')
      .notNull()
      .references(() => facilityTypes.code),
    weight: doublePrecision('weight').notNull(),
    minCount: integer('min_count').notNull().default(1),
    ...timestamps,
  },
  (t) => [uniqueIndex('facility_req_unique').on(t.sportId, t.facilityTypeCode)],
);

export const athletes = pgTable(
  'athletes',
  {
    id: pk(),
    humanId: text('human_id').notNull().unique(),
    nameEn: text('name_en').notNull(),
    nameHi: text('name_hi'),
    /** Phonetic key and folded text for cross-script search and duplicate detection. */
    nameKey: text('name_key').notNull(),
    searchText: text('search_text').notNull(),
    dateOfBirth: date('date_of_birth', { mode: 'string' }).notNull(),
    sex: text('sex').$type<Sex>().notNull(),
    photoUrl: text('photo_url'),
    phone: text('phone'),
    email: text('email'),
    homeDistrictId: uuid('home_district_id').references(() => districts.id),
    paraClassification: text('para_classification'),
    school: text('school'),
    schoolClass: text('school_class'),
    externalIds: jsonb('external_ids').$type<Record<string, string>>().notNull().default({}),
    consentStatus: text('consent_status')
      .$type<'none' | 'core' | 'full' | 'withdrawn'>()
      .notNull()
      .default('none'),
    /** Purposes in force (derived from `consents`), so devices can block capture offline (FR-REG-08). */
    consentPurposes: jsonb('consent_purposes').$type<ConsentPurpose[]>().notNull().default([]),
    primaryInstitutionId: uuid('primary_institution_id').references(() => institutions.id),
    primarySportId: uuid('primary_sport_id').references(() => sports.id),
    trainingStartedOn: date('training_started_on', { mode: 'string' }),
    status: text('status').$type<'active' | 'exited' | 'merged'>().notNull().default('active'),
    mergedIntoId: uuid('merged_into_id'),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    createdBy: uuid('created_by'),
    isDemo: isDemo(),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('athletes_user_id_idx').on(t.userId),
    index('athletes_inst_idx').on(t.primaryInstitutionId),
    index('athletes_name_key_idx').on(t.nameKey),
    index('athletes_dob_idx').on(t.dateOfBirth),
    index('athletes_search_idx').on(t.searchText),
  ],
);

export const guardians = pgTable(
  'guardians',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    nameHi: text('name_hi'),
    relationship: text('relationship').notNull(),
    phone: text('phone').notNull(),
    isPrimary: boolean('is_primary').notNull().default(true),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('guardians_user_id_idx').on(t.userId),
    index('guardians_athlete_idx').on(t.athleteId),
    index('guardians_phone_idx').on(t.phone),
  ],
);

export const coaches = pgTable(
  'coaches',
  {
    id: pk(),
    humanId: text('human_id').notNull().unique(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    nameEn: text('name_en').notNull(),
    nameHi: text('name_hi'),
    nameKey: text('name_key').notNull(),
    searchText: text('search_text').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    dateOfBirth: date('date_of_birth', { mode: 'string' }),
    sex: text('sex').$type<Sex>().notNull(),
    employmentType: text('employment_type').$type<EmploymentType>().notNull(),
    experienceYears: integer('experience_years').notNull().default(0),
    primaryInstitutionId: uuid('primary_institution_id')
      .notNull()
      .references(() => institutions.id),
    photoUrl: text('photo_url'),
    bio: text('bio'),
    active: boolean('active').notNull().default(true),
    joinedOn: date('joined_on', { mode: 'string' }),
    isDemo: isDemo(),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('coaches_user_id_idx').on(t.userId), index('coaches_inst_idx').on(t.primaryInstitutionId)],
);

export const coachSports = pgTable(
  'coach_sports',
  {
    id: pk(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id),
  },
  (t) => [uniqueIndex('coach_sport_unique').on(t.coachId, t.sportId)],
);

export const coachQualifications = pgTable(
  'coach_qualifications',
  {
    id: pk(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    issuer: text('issuer'),
    year: integer('year'),
    level: text('level'),
    validUntil: date('valid_until', { mode: 'string' }),
    ...timestamps,
  },
  (t) => [index('coach_qualifications_coach_id_idx').on(t.coachId)],
);

export const squads = pgTable(
  'squads',
  {
    id: pk(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id),
    name: text('name').notNull(),
    ageBand: text('age_band'),
    timetable: jsonb('timetable')
      .$type<{ weekday: number; start: string; minutes: number }[]>()
      .notNull()
      .default([]),
    active: boolean('active').notNull().default(true),
    isDemo: isDemo(),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('squads_inst_idx').on(t.institutionId)],
);

/** Effective-dated coach assignments (PRD §16.1 principle 3). */
export const squadCoaches = pgTable(
  'squad_coaches',
  {
    id: pk(),
    squadId: uuid('squad_id')
      .notNull()
      .references(() => squads.id, { onDelete: 'cascade' }),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id, { onDelete: 'cascade' }),
    role: text('role').$type<'head' | 'assistant'>().notNull().default('head'),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validTo: date('valid_to', { mode: 'string' }),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('squad_coaches_coach_idx').on(t.coachId), index('squad_coaches_squad_idx').on(t.squadId)],
);

export const enrolments = pgTable(
  'enrolments',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id),
    squadId: uuid('squad_id').references(() => squads.id, { onDelete: 'set null' }),
    isPrimary: boolean('is_primary').notNull().default(true),
    residential: boolean('residential').notNull().default(false),
    status: text('status').$type<EnrolmentStatus>().notNull().default('active'),
    startOn: date('start_on', { mode: 'string' }).notNull(),
    endOn: date('end_on', { mode: 'string' }),
    exitReasonCode: text('exit_reason_code'),
    transferredToId: uuid('transferred_to_id'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('enrolments_institution_id_idx').on(t.institutionId),
    index('enrolments_athlete_idx').on(t.athleteId),
    index('enrolments_squad_idx').on(t.squadId),
    // FR-REG-04: at most one active primary enrolment per athlete and sport.
    uniqueIndex('enrolments_one_active_primary')
      .on(t.athleteId, t.sportId)
      .where(sql`${t.status} = 'active' and ${t.isPrimary} = true and ${t.deletedAt} is null`),
  ],
);

export const consents = pgTable(
  'consents',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    guardianId: uuid('guardian_id').references(() => guardians.id, { onDelete: 'set null' }),
    noticeVersion: text('notice_version').notNull(),
    purposes: jsonb('purposes').$type<ConsentPurpose[]>().notNull(),
    method: text('method').$type<ConsentMethod>().notNull(),
    otpVerifiedAt: ts('otp_verified_at'),
    givenAt: ts('given_at').notNull().defaultNow(),
    withdrawnAt: ts('withdrawn_at'),
    withdrawnPurposes: jsonb('withdrawn_purposes').$type<ConsentPurpose[]>().notNull().default([]),
    recordedBy: uuid('recorded_by'),
    evidenceFileId: uuid('evidence_file_id'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('consents_guardian_id_idx').on(t.guardianId), index('consents_athlete_idx').on(t.athleteId)],
);

export const duplicateDecisions = pgTable('duplicate_decisions', {
  id: pk(),
  athleteId: uuid('athlete_id').notNull(),
  candidateAthleteId: uuid('candidate_athlete_id').notNull(),
  score: doublePrecision('score').notNull(),
  decision: text('decision').$type<'override' | 'merged'>().notNull(),
  reason: text('reason').notNull(),
  decidedBy: uuid('decided_by'),
  ...timestamps,
});

export const profileCorrections = pgTable(
  'profile_corrections',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    requestedByUserId: uuid('requested_by_user_id'),
    field: text('field').notNull(),
    oldValue: text('old_value'),
    newValue: text('new_value').notNull(),
    status: text('status').$type<'pending' | 'approved' | 'rejected'>().notNull().default('pending'),
    decidedBy: uuid('decided_by'),
    decisionReason: text('decision_reason'),
    decidedAt: ts('decided_at'),
    ...timestamps,
  },
  (t) => [index('profile_corrections_athlete_id_idx').on(t.athleteId)],
);
