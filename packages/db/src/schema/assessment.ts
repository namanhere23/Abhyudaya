import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { MeasurementMethod, Sex, VerificationState } from '@khel/core';
import { isDemo, pk, syncColumns, timestamps, ts } from './_common';
import { athletes, institutions, sports, squads } from './registry';

export interface PlausibilityBand {
  sex?: Sex[];
  ageMin: number;
  ageMax: number;
  min: number;
  max: number;
}

export const tests = pgTable('tests', {
  id: pk(),
  code: text('code').notNull().unique(),
  currentVersion: integer('current_version').notNull().default(1),
  active: boolean('active').notNull().default(true),
  ...timestamps,
});

/** Versioned test definitions (FR-ASM-01): editing a test creates a new version. */
export const testVersions = pgTable(
  'test_versions',
  {
    id: pk(),
    testId: uuid('test_id')
      .notNull()
      .references(() => tests.id),
    testCode: text('test_code').notNull(),
    version: integer('version').notNull(),
    nameEn: text('name_en').notNull(),
    nameHi: text('name_hi').notNull(),
    quality: text('quality').notNull(),
    unit: text('unit').notNull(),
    direction: text('direction').$type<'higher' | 'lower'>().notNull(),
    decimals: integer('decimals').notNull().default(2),
    protocolEn: text('protocol_en').notNull(),
    protocolHi: text('protocol_hi').notNull(),
    equipment: text('equipment'),
    attempts: integer('attempts').notNull().default(1),
    scoringRule: text('scoring_rule').$type<'best' | 'mean' | 'last'>().notNull().default('best'),
    plausibility: jsonb('plausibility').$type<PlausibilityBand[]>().notNull().default([]),
    typicalError: doublePrecision('typical_error').notNull(),
    minAge: doublePrecision('min_age').notNull().default(0),
    maxAge: doublePrecision('max_age').notNull().default(99),
    sportCodes: jsonb('sport_codes').$type<string[]>().notNull().default([]),
    methods: jsonb('methods').$type<MeasurementMethod[]>().notNull().default(['manual']),
    /** Anthropometric tests (height, sitting height, weight) feed growth/maturity, not progress. */
    isGrowth: boolean('is_growth').notNull().default(false),
    videoKind: text('video_kind').$type<'jump' | 'reps' | 'sprint' | null>(),
    sortOrder: integer('sort_order').notNull().default(0),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    createdBy: uuid('created_by'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('test_version_unique').on(t.testId, t.version),
    index('test_versions_code_idx').on(t.testCode),
  ],
);

export const batteries = pgTable('batteries', {
  id: pk(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameHi: text('name_hi').notNull(),
  sportId: uuid('sport_id').references(() => sports.id),
  sex: text('sex').$type<Sex>(),
  ageMin: doublePrecision('age_min').notNull().default(0),
  ageMax: doublePrecision('age_max').notNull().default(99),
  /** Higher priority wins when several batteries match (sport-specific over general). */
  priority: integer('priority').notNull().default(0),
  active: boolean('active').notNull().default(true),
  ...timestamps,
});

export const batteryTests = pgTable(
  'battery_tests',
  {
    id: pk(),
    batteryId: uuid('battery_id')
      .notNull()
      .references(() => batteries.id, { onDelete: 'cascade' }),
    testCode: text('test_code').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [uniqueIndex('battery_test_unique').on(t.batteryId, t.testCode)],
);

export const assessmentEvents = pgTable(
  'assessment_events',
  {
    id: pk(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    squadId: uuid('squad_id').references(() => squads.id, { onDelete: 'set null' }),
    batteryId: uuid('battery_id').references(() => batteries.id),
    name: text('name'),
    scheduledOn: date('scheduled_on', { mode: 'string' }).notNull(),
    heldOn: date('held_on', { mode: 'string' }),
    surface: text('surface'),
    indoor: boolean('indoor'),
    temperatureC: doublePrecision('temperature_c'),
    administratorUserId: uuid('administrator_user_id'),
    timingMethod: text('timing_method').$type<MeasurementMethod>(),
    status: text('status')
      .$type<'planned' | 'in_progress' | 'submitted' | 'locked'>()
      .notNull()
      .default('planned'),
    sheetFileId: uuid('sheet_file_id'),
    isDemo: isDemo(),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('assessment_events_squad_id_idx').on(t.squadId),
    index('events_inst_idx').on(t.institutionId, t.scheduledOn),
  ],
);

/** Append-only measurements (PRD §16.1 principle 2). */
export const results = pgTable(
  'results',
  {
    id: pk(),
    eventId: uuid('event_id').references(() => assessmentEvents.id, { onDelete: 'set null' }),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    testVersionId: uuid('test_version_id')
      .notNull()
      .references(() => testVersions.id),
    testCode: text('test_code').notNull(),
    attempts: jsonb('attempts').$type<number[]>().notNull().default([]),
    value: doublePrecision('value'),
    unit: text('unit').notNull(),
    method: text('method').$type<MeasurementMethod>().notNull(),
    measuredOn: date('measured_on', { mode: 'string' }).notNull(),
    measuredAt: ts('measured_at'),
    enteredBy: uuid('entered_by'),
    deviceId: uuid('device_id'),
    evidenceFileId: uuid('evidence_file_id'),
    verification: text('verification').$type<VerificationState>().notNull().default('unverified'),
    verifiedBy: uuid('verified_by'),
    verifiedAt: ts('verified_at'),
    exceptional: boolean('exceptional').notNull().default(false),
    status: text('status').$type<'valid' | 'absent' | 'injured' | 'invalid'>().notNull().default('valid'),
    statusReason: text('status_reason'),
    supersedesId: uuid('supersedes_id'),
    superseded: boolean('superseded').notNull().default(false),
    confirmedOutlier: boolean('confirmed_outlier').notNull().default(false),
    videoMeta: jsonb('video_meta').$type<{
      frameRate?: number;
      modelVersion?: string;
      confidence?: number;
    }>(),
    legacy: boolean('legacy').notNull().default(false),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('results_athlete_test_idx').on(t.athleteId, t.testCode, t.measuredOn),
    index('results_event_idx').on(t.eventId),
  ],
);
