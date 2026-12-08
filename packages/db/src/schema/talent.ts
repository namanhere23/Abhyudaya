import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { Sex } from '@khel/core';
import { isDemo, pk, timestamps, ts } from './_common';
import { districts } from './geo';
import { athletes, sports } from './registry';

export const talentSignals = pgTable(
  'talent_signals',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id').references(() => sports.id),
    computedOn: date('computed_on', { mode: 'string' }).notNull(),
    signal: doublePrecision('signal').notNull(),
    lower: doublePrecision('lower').notNull(),
    upper: doublePrecision('upper').notNull(),
    components: jsonb('components').$type<Record<string, number | null>>().notNull(),
    flags: jsonb('flags').$type<string[]>().notNull().default([]),
    relativeAgeQuarter: integer('relative_age_quarter'),
    maturityCategory: text('maturity_category'),
    trainingAgeYears: doublePrecision('training_age_years'),
    onWatchlist: boolean('on_watchlist').notNull().default(false),
    version: text('version').notNull(),
    isLatest: boolean('is_latest').notNull().default(true),
    ...timestamps,
  },
  (t) => [index('talent_athlete_idx').on(t.athleteId, t.isLatest)],
);

export const nominations = pgTable(
  'nominations',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    nominatedBy: uuid('nominated_by').notNull(),
    reason: text('reason').notNull(),
    evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status').$type<'pending' | 'acknowledged' | 'escalated'>().notNull().default('pending'),
    dueAt: ts('due_at').notNull(),
    acknowledgedBy: uuid('acknowledged_by'),
    acknowledgedAt: ts('acknowledged_at'),
    ...timestamps,
  },
  (t) => [index('nominations_athlete_id_idx').on(t.athleteId)],
);

export const watchlistActions = pgTable(
  'watchlist_actions',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    action: text('action').$type<'monitor' | 'invite' | 'not_now'>().notNull(),
    reason: text('reason').notNull(),
    byUserId: uuid('by_user_id').notNull(),
    ...timestamps,
  },
  (t) => [index('watchlist_actions_athlete_id_idx').on(t.athleteId)],
);

export const selectionEvents = pgTable(
  'selection_events',
  {
    id: pk(),
    // Null on legacy events: scope must be explicitly reconciled, never inferred from a creator's current job.
    scopeLevel: text('scope_level').$type<'state' | 'division'>(),
    scopeId: uuid('scope_id'),
    reviewRevision: integer('review_revision').notNull().default(1),
    name: text('name').notNull(),
    nameHi: text('name_hi'),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id),
    ageMin: doublePrecision('age_min').notNull(),
    ageMax: doublePrecision('age_max').notNull(),
    sex: text('sex').$type<Sex | null>(),
    intake: integer('intake').notNull(),
    criteria: jsonb('criteria').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status')
      .$type<'draft' | 'pool_built' | 'reviewing' | 'decided' | 'closed'>()
      .notNull()
      .default('draft'),
    closesOn: date('closes_on', { mode: 'string' }),
    createdBy: uuid('created_by').notNull(),
    isDemo: isDemo(),
    ...timestamps,
  },
  (t) => [
    index('selection_events_scope_idx').on(t.scopeLevel, t.scopeId),
    check(
      'selection_events_scope_check',
      sql`coalesce((${t.scopeLevel} is null and ${t.scopeId} is null) or
    (${t.scopeLevel} = 'state' and ${t.scopeId} is null) or
    (${t.scopeLevel} = 'division' and ${t.scopeId} is not null), false)`,
    ),
  ],
);

export const selectionCandidates = pgTable(
  'selection_candidates',
  {
    id: pk(),
    selectionId: uuid('selection_id')
      .notNull()
      .references(() => selectionEvents.id, { onDelete: 'cascade' }),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    maskedCode: text('masked_code').notNull(),
    source: text('source').$type<'criteria' | 'nomination' | 'trial' | 'manual'>().notNull(),
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull().default({}),
    trialScores: jsonb('trial_scores').$type<Record<string, number>>().notNull().default({}),
    decision: text('decision').$type<'selected' | 'waitlist' | 'not_selected' | null>(),
    decisionReason: text('decision_reason'),
    decidedBy: uuid('decided_by'),
    decidedAt: ts('decided_at'),
    notifiedAt: ts('notified_at'),
    ...timestamps,
  },
  (t) => [
    index('selection_candidates_athlete_id_idx').on(t.athleteId),
    index('candidates_selection_idx').on(t.selectionId),
  ],
);

export const panelMembers = pgTable(
  'panel_members',
  {
    id: pk(),
    selectionId: uuid('selection_id')
      .notNull()
      .references(() => selectionEvents.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull(),
    positionId: uuid('position_id'),
    expiresAt: ts('expires_at').notNull(),
    conflictDeclared: boolean('conflict_declared').notNull().default(false),
    conflictNote: text('conflict_note'),
    ...timestamps,
  },
  (t) => [index('panel_members_selection_id_idx').on(t.selectionId)],
);

export const trials = pgTable('trials', {
  id: pk(),
  name: text('name').notNull(),
  nameHi: text('name_hi'),
  sportId: uuid('sport_id')
    .notNull()
    .references(() => sports.id),
  districtId: uuid('district_id').references(() => districts.id),
  venue: text('venue'),
  heldOn: date('held_on', { mode: 'string' }).notNull(),
  batteryCode: text('battery_code'),
  status: text('status').$type<'planned' | 'open' | 'completed' | 'published'>().notNull().default('planned'),
  createdBy: uuid('created_by'),
  isDemo: isDemo(),
  ...timestamps,
});

/** Minimal-data prospects (FR-ASM-09); purged after retention unless opted into the talent pool. */
export const trialProspects = pgTable(
  'trial_prospects',
  {
    id: pk(),
    trialId: uuid('trial_id')
      .notNull()
      .references(() => trials.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    nameHi: text('name_hi'),
    dateOfBirth: date('date_of_birth', { mode: 'string' }).notNull(),
    sex: text('sex').$type<Sex>().notNull(),
    guardianPhone: text('guardian_phone'),
    consentMethod: text('consent_method').notNull(),
    talentPoolOptIn: boolean('talent_pool_opt_in').notNull().default(false),
    results: jsonb('results').$type<Record<string, number>>().notNull().default({}),
    score: doublePrecision('score'),
    meritRank: integer('merit_rank'),
    athleteId: uuid('athlete_id'),
    purgeAfter: date('purge_after', { mode: 'string' }).notNull(),
    ...timestamps,
  },
  (t) => [index('trial_prospects_trial_id_idx').on(t.trialId)],
);
