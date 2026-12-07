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
import type { ProgressStatus, Sex } from '@khel/core';
import { pk, syncColumns, timestamps, ts } from './_common';
import { athletes, institutions, sportEvents, sports } from './registry';
import { results } from './assessment';

export const normVersions = pgTable('norm_versions', {
  id: pk(),
  code: text('code').notNull().unique(),
  description: text('description').notNull(),
  source: text('source').$type<'fitted' | 'published' | 'synthetic'>().notNull(),
  isActive: boolean('is_active').notNull().default(false),
  ...timestamps,
});

/** LMS parameters per test, sex and age band (PRD §15.2, FR-ANL-01). */
export const normTables = pgTable(
  'norm_tables',
  {
    id: pk(),
    normVersionId: uuid('norm_version_id')
      .notNull()
      .references(() => normVersions.id, { onDelete: 'cascade' }),
    testCode: text('test_code').notNull(),
    sex: text('sex').$type<Sex>().notNull(),
    age: doublePrecision('age').notNull(),
    l: doublePrecision('l').notNull(),
    m: doublePrecision('m').notNull(),
    s: doublePrecision('s').notNull(),
    n: integer('n').notNull(),
    provisional: boolean('provisional').notNull().default(true),
  },
  (t) => [uniqueIndex('norm_row_unique').on(t.normVersionId, t.testCode, t.sex, t.age)],
);

export const derivedScores = pgTable(
  'derived_scores',
  {
    id: pk(),
    resultId: uuid('result_id')
      .notNull()
      .references(() => results.id, { onDelete: 'cascade' }),
    athleteId: uuid('athlete_id').notNull(),
    testCode: text('test_code').notNull(),
    ageAtTest: doublePrecision('age_at_test').notNull(),
    adjustedValue: doublePrecision('adjusted_value').notNull(),
    z: doublePrecision('z').notNull(),
    percentile: doublePrecision('percentile').notNull(),
    maturityAdjustedPercentile: doublePrecision('maturity_adjusted_percentile'),
    provisional: boolean('provisional').notNull(),
    normVersion: text('norm_version').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('derived_result_unique').on(t.resultId), index('derived_athlete_idx').on(t.athleteId)],
);

export const progressStatus = pgTable(
  'progress_status',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id').references(() => sports.id),
    cycleEnd: date('cycle_end', { mode: 'string' }).notNull(),
    compositeC: doublePrecision('composite_c'),
    cByTest: jsonb('c_by_test')
      .$type<Record<string, { c: number; rci: number; z1: number; z2: number }>>()
      .notNull()
      .default({}),
    status: text('status').$type<ProgressStatus>().notNull(),
    reasons: jsonb('reasons').$type<string[]>().notNull().default([]),
    ruleVersion: text('rule_version').notNull(),
    inputs: jsonb('inputs').$type<Record<string, unknown>>().notNull().default({}),
    isLatest: boolean('is_latest').notNull().default(true),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('progress_athlete_idx').on(t.athleteId, t.cycleEnd)],
);

/** The four headline performance metrics (brief): configuration … */
export const metricDefinitions = pgTable('metric_definitions', {
  id: pk(),
  code: text('code').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameHi: text('name_hi').notNull(),
  descriptionEn: text('description_en').notNull(),
  descriptionHi: text('description_hi').notNull(),
  icon: text('icon').notNull(),
  colorToken: text('color_token').notNull(),
  formula: text('formula').$type<'weighted_percentile'>().notNull().default('weighted_percentile'),
  /** Minimum share of mapped weight that must be measured for a score to be shown. */
  minCoverage: doublePrecision('min_coverage').notNull().default(0.5),
  displayOrder: integer('display_order').notNull().default(0),
  version: integer('version').notNull().default(1),
  active: boolean('active').notNull().default(true),
  ...timestamps,
});

export const metricTestMappings = pgTable(
  'metric_test_mappings',
  {
    id: pk(),
    metricCode: text('metric_code').notNull(),
    testCode: text('test_code').notNull(),
    weight: doublePrecision('weight').notNull(),
    /** null = every sport */
    sportCode: text('sport_code'),
    ageMin: doublePrecision('age_min').notNull().default(0),
    ageMax: doublePrecision('age_max').notNull().default(99),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validTo: date('valid_to', { mode: 'string' }),
    ...timestamps,
  },
  (t) => [index('metric_map_metric_idx').on(t.metricCode)],
);

/** … and computed values with full provenance (FR-ANL-09). */
export const metricScores = pgTable(
  'metric_scores',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    metricCode: text('metric_code').notNull(),
    asOf: date('as_of', { mode: 'string' }).notNull(),
    score: doublePrecision('score'),
    coverage: doublePrecision('coverage').notNull(),
    band: text('band'),
    inputs: jsonb('inputs').$type<unknown[]>().notNull().default([]),
    explanation: jsonb('explanation').$type<Record<string, unknown>>().notNull().default({}),
    configVersion: text('config_version').notNull(),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [uniqueIndex('metric_score_unique').on(t.athleteId, t.metricCode, t.asOf)],
);

/** Benchmarks per sport/event/test/metric, age category, sex and level (PRD §15.5). */
export const benchmarks = pgTable(
  'benchmarks',
  {
    id: pk(),
    sportId: uuid('sport_id').references(() => sports.id),
    testCode: text('test_code'),
    eventId: uuid('event_id').references(() => sportEvents.id),
    metricCode: text('metric_code'),
    ageCategory: text('age_category').notNull(),
    sex: text('sex').$type<Sex>().notNull(),
    level: text('level').notNull(),
    levelOrder: integer('level_order').notNull(),
    value: doublePrecision('value').notNull(),
    unit: text('unit').notNull(),
    source: text('source').notNull(),
    validFrom: date('valid_from', { mode: 'string' }).notNull(),
    validTo: date('valid_to', { mode: 'string' }),
    ...timestamps,
  },
  (t) => [index('benchmarks_lookup_idx').on(t.sportId, t.testCode, t.ageCategory, t.sex)],
);

/** District / state / national records used for "distance to record" insights. */
export const records = pgTable(
  'records',
  {
    id: pk(),
    scopeLevel: text('scope_level').$type<'institution' | 'district' | 'state' | 'national'>().notNull(),
    scopeId: uuid('scope_id'),
    sportId: uuid('sport_id').references(() => sports.id),
    testCode: text('test_code'),
    eventId: uuid('event_id').references(() => sportEvents.id),
    ageCategory: text('age_category').notNull(),
    sex: text('sex').$type<Sex>().notNull(),
    value: doublePrecision('value').notNull(),
    unit: text('unit').notNull(),
    holderName: text('holder_name'),
    holderAthleteId: uuid('holder_athlete_id'),
    setOn: date('set_on', { mode: 'string' }),
    source: text('source').notNull(),
    ...timestamps,
  },
  (t) => [index('records_lookup_idx').on(t.scopeLevel, t.scopeId, t.testCode, t.ageCategory, t.sex)],
);

/** Knowledge base mapping gap patterns to training emphases (PRD §15.5). */
export const focusAreaRules = pgTable('focus_area_rules', {
  id: pk(),
  sportCode: text('sport_code'),
  code: text('code').notNull().unique(),
  /** Gamification-style criteria over metric/test percentiles, e.g. {"all":[{"fact":"metric.speed","op":"<","value":40}]} */
  condition: jsonb('condition').$type<Record<string, unknown>>().notNull(),
  focusEn: text('focus_en').notNull(),
  focusHi: text('focus_hi').notNull(),
  rationale: text('rationale').notNull(),
  active: boolean('active').notNull().default(true),
  ...timestamps,
});

export const maturityEstimates = pgTable(
  'maturity_estimates',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    measuredOn: date('measured_on', { mode: 'string' }).notNull(),
    offsetYears: doublePrecision('offset_years').notNull(),
    errorYears: doublePrecision('error_years').notNull(),
    method: text('method').$type<'mirwald' | 'moore'>().notNull(),
    category: text('category').$type<'early' | 'on_time' | 'late'>().notNull(),
    ...timestamps,
  },
  (t) => [index('maturity_athlete_idx').on(t.athleteId)],
);

export const dqIssues = pgTable(
  'dq_issues',
  {
    id: pk(),
    kind: text('kind').notNull(),
    severity: text('severity').$type<'low' | 'medium' | 'high'>().notNull(),
    institutionId: uuid('institution_id').references(() => institutions.id, { onDelete: 'cascade' }),
    subjectType: text('subject_type').notNull(),
    subjectId: uuid('subject_id'),
    fingerprint: text('fingerprint').notNull().unique(),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status').$type<'open' | 'resolved' | 'dismissed'>().notNull().default('open'),
    resolvedBy: uuid('resolved_by'),
    resolvedAt: ts('resolved_at'),
    resolution: text('resolution'),
    /** What the reviewer wrote when acting on the issue (P17 workbench). */
    resolutionNote: text('resolution_note'),
    ...timestamps,
  },
  (t) => [index('dq_inst_status_idx').on(t.institutionId, t.status)],
);

export const dqScores = pgTable(
  'dq_scores',
  {
    id: pk(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id, { onDelete: 'cascade' }),
    periodEnd: date('period_end', { mode: 'string' }).notNull(),
    score: doublePrecision('score').notNull(),
    components: jsonb('components').$type<Record<string, number>>().notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('dq_score_unique').on(t.institutionId, t.periodEnd)],
);

export const analyticsRuns = pgTable('analytics_runs', {
  id: pk(),
  kind: text('kind').notNull(),
  status: text('status').$type<'running' | 'completed' | 'failed'>().notNull(),
  startedAt: ts('started_at').notNull().defaultNow(),
  finishedAt: ts('finished_at'),
  stats: jsonb('stats').$type<Record<string, unknown>>().notNull().default({}),
  error: text('error'),
});
