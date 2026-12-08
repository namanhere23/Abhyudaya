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
import { isDemo, pk, syncColumns, timestamps, ts } from './_common';
import { athletes } from './registry';
import { results } from './assessment';
import type { ChallengeDetails, PushUpChallenge } from '@khel/core';

/* ---------------------------------- Gamification (P16) ---------------------------------- */

export const badgeDefinitions = pgTable('badge_definitions', {
  id: pk(),
  code: text('code').notNull().unique(),
  subjectType: text('subject_type').$type<'athlete' | 'coach'>().notNull(),
  category: text('category').notNull(),
  tier: text('tier').$type<'bronze' | 'silver' | 'gold' | 'platinum'>().notNull(),
  nameEn: text('name_en').notNull(),
  nameHi: text('name_hi').notNull(),
  descriptionEn: text('description_en').notNull(),
  descriptionHi: text('description_hi').notNull(),
  icon: text('icon').notNull(),
  /** Rule-engine criteria evaluated by @khel/core/gamification. */
  criteria: jsonb('criteria').$type<Record<string, unknown>>().notNull(),
  xp: integer('xp').notNull().default(0),
  repeatable: text('repeatable').$type<'once' | 'per_season' | 'per_cycle'>().notNull().default('once'),
  isMilestone: boolean('is_milestone').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  ...timestamps,
});

export const awards = pgTable(
  'awards',
  {
    id: pk(),
    badgeCode: text('badge_code').notNull(),
    subjectType: text('subject_type').$type<'athlete' | 'coach'>().notNull(),
    subjectId: uuid('subject_id').notNull(),
    periodKey: text('period_key').notNull().default('once'),
    context: jsonb('context').$type<Record<string, unknown>>().notNull().default({}),
    awardedAt: ts('awarded_at').notNull().defaultNow(),
    seenAt: ts('seen_at'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('award_unique').on(t.badgeCode, t.subjectType, t.subjectId, t.periodKey),
    index('awards_subject_idx').on(t.subjectType, t.subjectId),
  ],
);

export const levelDefinitions = pgTable(
  'level_definitions',
  {
    id: pk(),
    subjectType: text('subject_type').$type<'athlete' | 'coach'>().notNull(),
    level: integer('level').notNull(),
    nameEn: text('name_en').notNull(),
    nameHi: text('name_hi').notNull(),
    minXp: integer('min_xp').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('level_unique').on(t.subjectType, t.level)],
);

export const xpLedger = pgTable(
  'xp_ledger',
  {
    id: pk(),
    subjectType: text('subject_type').$type<'athlete' | 'coach'>().notNull(),
    subjectId: uuid('subject_id').notNull(),
    source: text('source').notNull(),
    sourceId: text('source_id').notNull(),
    xp: integer('xp').notNull(),
    /** When the event happened (not when the ledger row was written), for season leaderboards. */
    earnedOn: date('earned_on', { mode: 'string' }).notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('xp_unique').on(t.subjectType, t.subjectId, t.source, t.sourceId),
    index('xp_subject_idx').on(t.subjectType, t.subjectId, t.earnedOn),
  ],
);

export const personalRecords = pgTable(
  'personal_records',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    testCode: text('test_code').notNull(),
    value: doublePrecision('value').notNull(),
    previousValue: doublePrecision('previous_value'),
    resultId: uuid('result_id').references(() => results.id, { onDelete: 'cascade' }),
    setOn: date('set_on', { mode: 'string' }).notNull(),
    isCurrent: boolean('is_current').notNull().default(true),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('personal_records_result_id_idx').on(t.resultId),
    index('pr_athlete_idx').on(t.athleteId, t.testCode),
    uniqueIndex('pr_unique').on(t.athleteId, t.testCode, t.resultId),
  ],
);

export const streaks = pgTable(
  'streaks',
  {
    id: pk(),
    subjectType: text('subject_type').$type<'athlete' | 'coach'>().notNull(),
    subjectId: uuid('subject_id').notNull(),
    kind: text('kind').notNull(),
    current: integer('current').notNull().default(0),
    best: integer('best').notNull().default(0),
    lastEventOn: date('last_event_on', { mode: 'string' }),
    ...timestamps,
  },
  (t) => [uniqueIndex('streak_unique').on(t.subjectType, t.subjectId, t.kind)],
);

export const leaderboardDefinitions = pgTable('leaderboard_definitions', {
  id: pk(),
  code: text('code').notNull().unique(),
  subjectType: text('subject_type').$type<'athlete' | 'coach'>().notNull(),
  nameEn: text('name_en').notNull(),
  nameHi: text('name_hi').notNull(),
  descriptionEn: text('description_en').notNull(),
  descriptionHi: text('description_hi').notNull(),
  /** test value, metric score, composite progress, improvement, xp or coach index */
  measure: text('measure').$type<'test' | 'metric' | 'improvement' | 'xp' | 'coach_index'>().notNull(),
  measureCode: text('measure_code'),
  scopeLevels: jsonb('scope_levels').$type<string[]>().notNull(),
  period: text('period').$type<'season' | 'quarter' | 'all_time'>().notNull().default('season'),
  minParticipants: integer('min_participants').notNull().default(5),
  verifiedOnly: boolean('verified_only').notNull().default(false),
  /** athletes: 'names' | 'initials'; coaches: 'officials_and_self' | 'all' */
  visibility: text('visibility').notNull().default('initials'),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  ...timestamps,
});

/* ----------------------------------- Goals (P11) ----------------------------------- */

export const goals = pgTable(
  'goals',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'test' | 'metric' | 'benchmark' | 'custom'>().notNull(),
    titleEn: text('title_en').notNull(),
    titleHi: text('title_hi'),
    testCode: text('test_code'),
    metricCode: text('metric_code'),
    benchmarkId: uuid('benchmark_id'),
    baselineValue: doublePrecision('baseline_value'),
    targetValue: doublePrecision('target_value'),
    unit: text('unit'),
    direction: text('direction').$type<'higher' | 'lower'>(),
    startOn: date('start_on', { mode: 'string' }).notNull(),
    targetDate: date('target_date', { mode: 'string' }).notNull(),
    status: text('status')
      .$type<'proposed' | 'active' | 'achieved' | 'missed' | 'cancelled'>()
      .notNull()
      .default('active'),
    achievedOn: date('achieved_on', { mode: 'string' }),
    createdBy: uuid('created_by'),
    proposedByAthlete: boolean('proposed_by_athlete').notNull().default(false),
    notes: text('notes'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('goals_athlete_idx').on(t.athleteId)],
);

export const goalMilestones = pgTable(
  'goal_milestones',
  {
    id: pk(),
    goalId: uuid('goal_id')
      .notNull()
      .references(() => goals.id, { onDelete: 'cascade' }),
    titleEn: text('title_en').notNull(),
    titleHi: text('title_hi'),
    targetValue: doublePrecision('target_value'),
    dueOn: date('due_on', { mode: 'string' }).notNull(),
    achievedOn: date('achieved_on', { mode: 'string' }),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('goal_milestones_goal_id_idx').on(t.goalId)],
);

/* --------------------------------- Narratives (P18) --------------------------------- */

export const narratives = pgTable(
  'narratives',
  {
    id: pk(),
    subjectType: text('subject_type').notNull(),
    subjectId: uuid('subject_id').notNull(),
    kind: text('kind').$type<'athlete_summary' | 'institution_report' | 'district_report'>().notNull(),
    lang: text('lang').$type<'en' | 'hi'>().notNull(),
    period: text('period'),
    text: text('text').notNull(),
    facts: jsonb('facts').$type<Record<string, unknown>>().notNull(),
    generator: text('generator').$type<'llm' | 'template'>().notNull(),
    model: text('model'),
    grounded: boolean('grounded').notNull(),
    status: text('status').$type<'draft' | 'approved' | 'rejected'>().notNull().default('draft'),
    editedText: text('edited_text'),
    approvedBy: uuid('approved_by'),
    approvedAt: ts('approved_at'),
    ...timestamps,
  },
  (t) => [index('narratives_subject_idx').on(t.subjectType, t.subjectId, t.kind)],
);

/* ---------------------------------- Video (P18) ---------------------------------- */

export const videoAssets = pgTable(
  'video_assets',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    resultId: uuid('result_id'),
    fileId: uuid('file_id'),
    testCode: text('test_code').notNull(),
    frameRate: doublePrecision('frame_rate').notNull(),
    durationMs: integer('duration_ms'),
    uploadReason: text('upload_reason').$type<'verification' | 'sample' | 'review'>(),
    retentionUntil: date('retention_until', { mode: 'string' }).notNull(),
    consentCheckedAt: ts('consent_checked_at').notNull(),
    deletedAt: ts('deleted_at'),
    createdBy: uuid('created_by'),
    ...timestamps,
  },
  (t) => [index('video_assets_athlete_id_idx').on(t.athleteId)],
);

export const videoAnalyses = pgTable(
  'video_analyses',
  {
    id: pk(),
    videoId: uuid('video_id').references(() => videoAssets.id, { onDelete: 'cascade' }),
    athleteId: uuid('athlete_id').notNull(),
    resultId: uuid('result_id'),
    kind: text('kind').$type<'jump' | 'reps' | 'sprint'>().notNull(),
    modelVersion: text('model_version').notNull(),
    frameRate: doublePrecision('frame_rate').notNull(),
    outputs: jsonb('outputs').$type<Record<string, unknown>>().notNull(),
    confidence: doublePrecision('confidence').notNull(),
    confirmedBy: uuid('confirmed_by'),
    confirmedAt: ts('confirmed_at'),
    ...timestamps,
  },
  (t) => [index('video_analyses_video_id_idx').on(t.videoId)],
);

export const pushUpExperiments = pgTable(
  'push_up_experiments',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    baselineId: uuid('baseline_id')
      .notNull()
      .unique()
      .references(() => videoAnalyses.id, { onDelete: 'cascade' }),
    state: text('state').$type<PushUpChallenge['state']>().notNull(),
    details: jsonb('details').$type<ChallengeDetails>().notNull(),
    approvedBy: uuid('approved_by'),
    approvedAt: ts('approved_at'),
    ...timestamps,
  },
  (t) => [index('push_up_experiments_athlete_idx').on(t.athleteId)],
);

export const videoAnnotations = pgTable(
  'video_annotations',
  {
    id: pk(),
    videoId: uuid('video_id')
      .notNull()
      .references(() => videoAssets.id, { onDelete: 'cascade' }),
    frame: integer('frame').notNull(),
    kind: text('kind').$type<'line' | 'angle' | 'text'>().notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    createdBy: uuid('created_by'),
    ...timestamps,
  },
  (t) => [index('video_annotations_video_id_idx').on(t.videoId)],
);

/* --------------------------------- Reports (P17) --------------------------------- */

export const reportSchedules = pgTable('report_schedules', {
  id: pk(),
  kind: text('kind').notNull(),
  scopeLevel: text('scope_level').notNull(),
  scopeId: uuid('scope_id'),
  frequency: text('frequency').$type<'monthly' | 'quarterly' | 'weekly'>().notNull(),
  lang: text('lang').$type<'en' | 'hi'>().notNull().default('en'),
  recipients: jsonb('recipients').$type<string[]>().notNull().default([]),
  active: boolean('active').notNull().default(true),
  createdBy: uuid('created_by'),
  isDemo: isDemo(),
  ...timestamps,
});

export const reportJobs = pgTable('report_jobs', {
  id: pk(),
  kind: text('kind').notNull(),
  scopeLevel: text('scope_level').notNull(),
  scopeId: uuid('scope_id'),
  period: text('period').notNull(),
  lang: text('lang').$type<'en' | 'hi'>().notNull().default('en'),
  status: text('status').$type<'queued' | 'running' | 'ready' | 'failed'>().notNull().default('queued'),
  fileId: uuid('file_id'),
  scheduleId: uuid('schedule_id'),
  requestedBy: uuid('requested_by'),
  error: text('error'),
  finishedAt: ts('finished_at'),
  isDemo: isDemo(),
  ...timestamps,
});
