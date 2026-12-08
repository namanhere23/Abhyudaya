import { pgTable, text, uuid, jsonb, index, integer, uniqueIndex, date } from 'drizzle-orm/pg-core';
import type { StrategyObjective } from '@khel/core';
import { pk, timestamps, ts } from './_common';
import { competitions } from './competition';
/** Immutable scenario revisions. Reports are regenerated under current scope and consent. */
export const strategyRevisions = pgTable(
  'strategy_revisions',
  {
    id: pk(),
    planId: uuid('plan_id').notNull(),
    revision: integer('revision').notNull(),
    ownerId: uuid('owner_id').notNull(),
    positionId: uuid('position_id').notNull(),
    competitionId: uuid('competition_id')
      .notNull()
      .references(() => competitions.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    objective: jsonb('objective').$type<StrategyObjective>().notNull(),
    evidence: jsonb('evidence').$type<{ version: 1; resultIds: string[]; digest: string; cutoff: string }>(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('strategy_revision_unique').on(t.planId, t.revision),
    index('strategy_owner_idx').on(t.ownerId, t.positionId),
    index('strategy_comp_idx').on(t.competitionId),
  ],
);

export const strategyReviews = pgTable(
  'strategy_reviews',
  {
    id: pk(),
    revisionId: uuid('revision_id')
      .notNull()
      .references(() => strategyRevisions.id, { onDelete: 'cascade' }),
    state: text('state').$type<'submitted' | 'approved' | 'returned'>().notNull(),
    digest: text('digest').notNull(),
    reviewerId: uuid('reviewer_id'),
    reason: text('reason'),
    dueOn: date('due_on', { mode: 'string' }).notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('strategy_review_revision').on(t.revisionId)],
);
export const strategyTasks = pgTable(
  'strategy_tasks',
  {
    id: pk(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => strategyReviews.id, { onDelete: 'cascade' }),
    resultId: uuid('result_id').notNull(),
    assessmentId: uuid('assessment_id'),
    completedResultId: uuid('completed_result_id'),
    ...timestamps,
  },
  (t) => [uniqueIndex('strategy_task_source').on(t.reviewId, t.resultId)],
);
export const strategyRuns = pgTable(
  'strategy_runs',
  {
    id: pk(),
    revisionId: uuid('revision_id')
      .notNull()
      .references(() => strategyRevisions.id, { onDelete: 'cascade' }),
    state: text('state').$type<'queued' | 'running' | 'ready' | 'failed'>().notNull(),
    lease: uuid('lease'),
    leaseUntil: ts('lease_until'),
    evidence: jsonb('evidence').$type<NonNullable<typeof strategyRevisions.$inferSelect.evidence>>(),
    ...timestamps,
  },
  (t) => [
    index('strategy_run_lease_idx').on(t.state, t.leaseUntil),
    index('strategy_run_revision_idx').on(t.revisionId, t.createdAt),
  ],
);
