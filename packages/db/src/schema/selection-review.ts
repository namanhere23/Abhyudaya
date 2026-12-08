import { index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type {
  ReviewAnalysis,
  SelectionRubric,
  SelectionReviewCandidate,
  SelectionReviewSettings,
} from '@khel/core';
import { pk, timestamps, ts } from './_common';
import { selectionEvents } from './talent';

export const selectionRubrics = pgTable(
  'selection_rubric_versions',
  {
    id: pk(),
    selectionId: uuid('selection_id')
      .notNull()
      .references(() => selectionEvents.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    rubric: jsonb('rubric').$type<SelectionRubric>().notNull(),
    approvedBy: uuid('approved_by').notNull(),
    reason: text('reason').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('selection_rubric_version_unique').on(t.selectionId, t.version)],
);

export const selectionReviewRuns = pgTable(
  'selection_review_runs',
  {
    id: pk(),
    selectionId: uuid('selection_id')
      .notNull()
      .references(() => selectionEvents.id, { onDelete: 'cascade' }),
    requestId: uuid('request_id').notNull(),
    fingerprint: text('fingerprint').notNull(),
    requestedBy: uuid('requested_by').notNull(),
    principal: jsonb('principal').$type<Record<string, unknown>>().notNull(),
    rubric: jsonb('rubric').$type<SelectionRubric>().notNull(),
    candidates: jsonb('candidates').$type<SelectionReviewCandidate[]>().notNull(),
    settings: jsonb('settings').$type<SelectionReviewSettings>().notNull(),
    analysis: jsonb('analysis').$type<ReviewAnalysis>().notNull(),
    advice: jsonb('advice')
      .$type<{ findingId: string; question: string; explanation: string }[]>()
      .notNull()
      .default([]),
    lang: text('lang').$type<'en' | 'hi'>().notNull(),
    status: text('status').$type<'running' | 'completed' | 'failed'>().notNull().default('running'),
    mode: text('mode').$type<'ai_assisted' | 'deterministic_only'>().notNull().default('deterministic_only'),
    fallback: text('fallback'),
    model: text('model'),
    leaseUntil: ts('lease_until'),
    reviewedAt: ts('reviewed_at'),
    reviewedBy: uuid('reviewed_by'),
    reviewedReason: text('reviewed_reason'),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('selection_review_request_unique').on(t.selectionId, t.requestId),
    index('selection_review_pending_idx').on(t.status, t.leaseUntil),
  ],
);

export const selectionReviewResponses = pgTable(
  'selection_review_responses',
  {
    id: pk(),
    runId: uuid('run_id')
      .notNull()
      .references(() => selectionReviewRuns.id, { onDelete: 'cascade' }),
    findingId: text('finding_id').notNull(),
    action: text('action').notNull(),
    reason: text('reason').notNull(),
    actorId: uuid('actor_id').notNull(),
    ...timestamps,
  },
  (t) => [index('selection_review_responses_run_idx').on(t.runId)],
);

export const selectionReviewScenarios = pgTable(
  'selection_review_scenarios',
  {
    id: pk(),
    runId: uuid('run_id')
      .notNull()
      .references(() => selectionReviewRuns.id, { onDelete: 'cascade' }),
    weights: jsonb('weights').$type<Record<string, number>>().notNull(),
    analysis: jsonb('analysis').$type<ReviewAnalysis>().notNull(),
    actorId: uuid('actor_id').notNull(),
    ...timestamps,
  },
  (t) => [index('selection_review_scenarios_run_idx').on(t.runId)],
);
