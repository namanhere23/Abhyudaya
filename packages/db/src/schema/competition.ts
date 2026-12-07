import { date, doublePrecision, index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import type { CompetitionLevel, Normalised, VerificationState } from '@khel/core';
import { isDemo, pk, syncColumns, timestamps, ts } from './_common';
import { districts } from './geo';
import { athletes, sportEvents, sports } from './registry';

export const competitions = pgTable(
  'competitions',
  {
    id: pk(),
    name: text('name').notNull(),
    nameHi: text('name_hi'),
    organiser: text('organiser'),
    level: text('level').$type<CompetitionLevel>().notNull(),
    stream: text('stream').notNull().default('open'),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id),
    ageCategories: jsonb('age_categories').$type<string[]>().notNull().default([]),
    startOn: date('start_on', { mode: 'string' }).notNull(),
    endOn: date('end_on', { mode: 'string' }).notNull(),
    venue: text('venue'),
    districtId: uuid('district_id').references(() => districts.id),
    status: text('status').$type<'proposed' | 'approved' | 'rejected'>().notNull().default('approved'),
    proposedBy: uuid('proposed_by'),
    approvedBy: uuid('approved_by'),
    isDemo: isDemo(),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('competitions_sport_date_idx').on(t.sportId, t.startOn)],
);

export const competitionResults = pgTable(
  'competition_results',
  {
    id: pk(),
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => sportEvents.id),
    ageCategory: text('age_category'),
    round: text('round').notNull().default('final'),
    performance: doublePrecision('performance'),
    unit: text('unit'),
    rank: integer('rank'),
    medal: text('medal').$type<'gold' | 'silver' | 'bronze' | null>(),
    fieldSize: integer('field_size'),
    wind: doublePrecision('wind'),
    evidenceFileId: uuid('evidence_file_id'),
    verification: text('verification').$type<VerificationState>().notNull().default('unverified'),
    verifiedBy: uuid('verified_by'),
    verifiedAt: ts('verified_at'),
    /** { method, groupSize, percentile, tableVersion, points } (FR-CMP-05) */
    normalised: jsonb('normalised').$type<Normalised>(),
    source: text('source').$type<'manual' | 'extraction' | 'import'>().notNull().default('manual'),
    enteredBy: uuid('entered_by'),
    supersedesId: uuid('supersedes_id'),
    superseded: integer('superseded').notNull().default(0),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('comp_results_athlete_idx').on(t.athleteId),
    index('comp_results_comp_idx').on(t.competitionId),
  ],
);

export const bouts = pgTable(
  'bouts',
  {
    id: pk(),
    competitionId: uuid('competition_id').references(() => competitions.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    opponentAthleteId: uuid('opponent_athlete_id').references(() => athletes.id, { onDelete: 'set null' }),
    opponentName: text('opponent_name'),
    round: text('round'),
    score: text('score'),
    outcome: text('outcome').$type<'win' | 'loss' | 'draw'>().notNull(),
    boutDate: date('bout_date', { mode: 'string' }).notNull(),
    verification: text('verification').$type<VerificationState>().notNull().default('unverified'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('bouts_opponent_athlete_id_idx').on(t.opponentAthleteId),
    index('bouts_competition_id_idx').on(t.competitionId),
    index('bouts_athlete_idx').on(t.athleteId),
  ],
);

/** Glicko-2 ratings for head-to-head sports (FR-CMP-06). */
export const ratings = pgTable(
  'ratings',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id')
      .notNull()
      .references(() => sports.id),
    rating: doublePrecision('rating').notNull(),
    rd: doublePrecision('rd').notNull(),
    volatility: doublePrecision('volatility').notNull(),
    periodEnd: date('period_end', { mode: 'string' }).notNull(),
    bouts: integer('bouts').notNull().default(0),
    ...timestamps,
  },
  (t) => [index('ratings_athlete_idx').on(t.athleteId, t.sportId)],
);

export interface ExtractedRow {
  rowNo: number;
  name: string;
  dob?: string | null;
  institution?: string | null;
  event?: string | null;
  performance?: number | null;
  rank?: number | null;
  medal?: string | null;
  match?: { athleteId: string; humanId: string; name: string; score: number } | null;
  status: 'pending' | 'confirmed' | 'rejected';
  corrected?: Record<string, unknown>;
}

export const extractionJobs = pgTable(
  'extraction_jobs',
  {
    id: pk(),
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    fileId: uuid('file_id'),
    fileName: text('file_name').notNull(),
    status: text('status').$type<'queued' | 'extracted' | 'reviewing' | 'completed' | 'failed'>().notNull(),
    extractor: text('extractor').notNull(),
    rows: jsonb('rows').$type<ExtractedRow[]>().notNull().default([]),
    error: text('error'),
    createdBy: uuid('created_by'),
    completedBy: uuid('completed_by'),
    completedAt: ts('completed_at'),
    ...timestamps,
  },
  (t) => [index('extraction_jobs_competition_id_idx').on(t.competitionId)],
);
