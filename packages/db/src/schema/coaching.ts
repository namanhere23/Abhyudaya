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
import { pk, syncColumns, timestamps, ts } from './_common';
import { coaches, sports } from './registry';

/** Descriptive summaries (MVP) and Coach Development Index (R2) per coach, sport and period. */
export const coachSummaries = pgTable(
  'coach_summaries',
  {
    id: pk(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id, { onDelete: 'cascade' }),
    sportId: uuid('sport_id').references(() => sports.id),
    periodEnd: date('period_end', { mode: 'string' }).notNull(),
    kind: text('kind').$type<'descriptive' | 'index'>().notNull(),
    estimate: doublePrecision('estimate'),
    lower: doublePrecision('lower'),
    upper: doublePrecision('upper'),
    probabilityAbove: doublePrecision('probability_above'),
    category: text('category').$type<'above' | 'as_expected' | 'below' | 'insufficient'>().notNull(),
    nAthletes: integer('n_athletes').notNull(),
    exposureMonths: doublePrecision('exposure_months').notNull(),
    retention: doublePrecision('retention'),
    attendance: doublePrecision('attendance'),
    context: jsonb('context').$type<Record<string, unknown>>().notNull().default({}),
    modelVersion: text('model_version').notNull(),
    sharedAt: ts('shared_at'),
    ...timestamps,
  },
  (t) => [
    index('coach_summary_idx').on(t.coachId, t.periodEnd),
    // One summary of each kind per coach, sport and period: a re-run replaces it.
    uniqueIndex('coach_summary_unique').on(t.coachId, t.sportId, t.periodEnd, t.kind),
  ],
);

export const coachNotes = pgTable(
  'coach_notes',
  {
    id: pk(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id, { onDelete: 'cascade' }),
    periodEnd: date('period_end', { mode: 'string' }),
    text: text('text').notNull(),
    createdBy: uuid('created_by'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('coach_notes_coach_id_idx').on(t.coachId)],
);

export const developmentPlans = pgTable(
  'development_plans',
  {
    id: pk(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id, { onDelete: 'cascade' }),
    reviewPeriodEnd: date('review_period_end', { mode: 'string' }).notNull(),
    agreedOn: date('agreed_on', { mode: 'string' }),
    agreedBy: uuid('agreed_by'),
    status: text('status').$type<'draft' | 'agreed' | 'completed'>().notNull().default('draft'),
    ...timestamps,
  },
  (t) => [index('development_plans_coach_id_idx').on(t.coachId)],
);

export const planActions = pgTable(
  'plan_actions',
  {
    id: pk(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => developmentPlans.id, { onDelete: 'cascade' }),
    type: text('type').$type<'course' | 'mentoring' | 'equipment' | 'assistant' | 'other'>().notNull(),
    description: text('description').notNull(),
    ownerUserId: uuid('owner_user_id'),
    dueOn: date('due_on', { mode: 'string' }).notNull(),
    status: text('status').$type<'open' | 'done' | 'cancelled'>().notNull().default('open'),
    completedOn: date('completed_on', { mode: 'string' }),
    ...timestamps,
  },
  (t) => [index('plan_actions_plan_id_idx').on(t.planId)],
);

export const coachRequests = pgTable(
  'coach_requests',
  {
    id: pk(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id, { onDelete: 'cascade' }),
    type: text('type').$type<'equipment' | 'assistant' | 'training'>().notNull(),
    justification: text('justification').notNull(),
    status: text('status').$type<'submitted' | 'approved' | 'rejected'>().notNull().default('submitted'),
    decidedBy: uuid('decided_by'),
    decisionReason: text('decision_reason'),
    decidedAt: ts('decided_at'),
    ...timestamps,
  },
  (t) => [index('coach_requests_coach_id_idx').on(t.coachId)],
);

/** Anonymous athlete feedback (FR-COA-08): no athlete id is stored with a response. */
export const feedbackSurveys = pgTable(
  'feedback_surveys',
  {
    id: pk(),
    coachId: uuid('coach_id')
      .notNull()
      .references(() => coaches.id, { onDelete: 'cascade' }),
    term: text('term').notNull(),
    opensOn: date('opens_on', { mode: 'string' }).notNull(),
    closesOn: date('closes_on', { mode: 'string' }).notNull(),
    ...timestamps,
  },
  (t) => [
    index('feedback_surveys_coach_id_idx').on(t.coachId),
    uniqueIndex('feedback_surveys_coach_term').on(t.coachId, t.term),
  ],
);

export const feedbackResponses = pgTable(
  'feedback_responses',
  {
    id: pk(),
    surveyId: uuid('survey_id')
      .notNull()
      .references(() => feedbackSurveys.id, { onDelete: 'cascade' }),
    scores: jsonb('scores').$type<Record<string, number>>().notNull(),
    ...timestamps,
  },
  (t) => [index('feedback_responses_survey_id_idx').on(t.surveyId)],
);

/** Tracks which athletes already answered (separately from answers, to preserve anonymity). */
export const feedbackParticipation = pgTable(
  'feedback_participation',
  {
    id: pk(),
    surveyId: uuid('survey_id')
      .notNull()
      .references(() => feedbackSurveys.id, { onDelete: 'cascade' }),
    athleteId: uuid('athlete_id').notNull(),
    ...timestamps,
  },
  (t) => [
    index('feedback_participation_survey_id_idx').on(t.surveyId),
    // An athlete answers a survey once.
    uniqueIndex('feedback_participation_once').on(t.surveyId, t.athleteId),
  ],
);
