import {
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
import { pk, timestamps, ts } from './_common';
import { athletes } from './registry';
import type { CourtCalibration, MatchAnalysis, MatchObservations, Point } from '@khel/core';

/* ------------------------------ Match analysis (P25) ------------------------------ */

/** The court points a person clicked and what was derived from them, kept so results can be redrawn. */
export interface StoredMatchCalibration {
  courtCode: string;
  clicks: Record<string, Point>;
  result: CourtCalibration;
}

/**
 * One analysed match clip. The video never leaves the device: the row keeps the observations the browser
 * extracted (positions, poses, ball points) and the analysis the server computed from them, so it can be
 * recomputed when settings change. Removed at its retention date, or when a linked athlete's video consent
 * lapses.
 */
export const matchAnalyses = pgTable(
  'match_analyses',
  {
    id: pk(),
    sportCode: text('sport_code').notNull(),
    courtCode: text('court_code').notNull(),
    title: text('title').notNull(),
    recordedOn: date('recorded_on', { mode: 'string' }),
    frameRate: doublePrecision('frame_rate').notNull(),
    durationMs: integer('duration_ms').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    modelVersion: text('model_version').notNull(),
    calibration: jsonb('calibration').$type<StoredMatchCalibration>().notNull(),
    observations: jsonb('observations').$type<MatchObservations>().notNull(),
    outputs: jsonb('outputs').$type<MatchAnalysis>().notNull(),
    confidence: doublePrecision('confidence').notNull(),
    status: text('status').$type<'draft' | 'confirmed'>().notNull().default('draft'),
    /** Raised whenever the analysis is recomputed; cached AI text from an older revision is not kept. */
    revision: integer('revision').notNull().default(1),
    confirmedBy: uuid('confirmed_by'),
    confirmedAt: ts('confirmed_at'),
    /** AI coaching text per language, with the model version that wrote it. */
    insights: jsonb('insights').$type<Record<string, unknown>>().notNull().default({}),
    createdBy: uuid('created_by').notNull(),
    retentionUntil: date('retention_until', { mode: 'string' }).notNull(),
    ...timestamps,
  },
  (t) => [
    index('match_analyses_created_by_idx').on(t.createdBy),
    index('match_analyses_retention_idx').on(t.retentionUntil),
  ],
);

/** The tracked players of an analysis; linking one to an athlete needs scope and video consent. */
export const matchParticipants = pgTable(
  'match_participants',
  {
    id: pk(),
    analysisId: uuid('analysis_id')
      .notNull()
      .references(() => matchAnalyses.id, { onDelete: 'cascade' }),
    playerKey: text('player_key').notNull(),
    team: text('team').$type<'A' | 'B'>().notNull(),
    handedness: text('handedness').$type<'right' | 'left'>().notNull(),
    athleteId: uuid('athlete_id').references(() => athletes.id, { onDelete: 'set null' }),
    consentCheckedAt: ts('consent_checked_at'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('match_participants_analysis_player_idx').on(t.analysisId, t.playerKey),
    index('match_participants_athlete_idx').on(t.athleteId),
  ],
);
