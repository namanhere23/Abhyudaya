import { sql } from 'drizzle-orm';
import { boolean, date, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { CaseState } from '@khel/core';
import { pk, syncColumns, timestamps, ts } from './_common';
import { users } from './identity';

/** Alert rule definitions (FR-ALR-01, FR-ALR-08): thresholds are data, versioned. */
export const alertRules = pgTable('alert_rules', {
  id: pk(),
  type: text('type').notNull().unique(),
  version: integer('version').notNull().default(1),
  enabled: boolean('enabled').notNull().default(true),
  severity: text('severity').$type<'low' | 'medium' | 'high' | 'critical'>().notNull(),
  params: jsonb('params').$type<Record<string, number | string | boolean>>().notNull().default({}),
  ownerRole: text('owner_role').notNull(),
  deadlineDays: integer('deadline_days').notNull(),
  nameEn: text('name_en').notNull(),
  nameHi: text('name_hi').notNull(),
  definitionEn: text('definition_en').notNull(),
  definitionHi: text('definition_hi').notNull(),
  ...timestamps,
});

export const alerts = pgTable(
  'alerts',
  {
    id: pk(),
    type: text('type').notNull(),
    ruleVersion: integer('rule_version').notNull(),
    subjectType: text('subject_type').notNull(),
    subjectId: uuid('subject_id').notNull(),
    athleteId: uuid('athlete_id'),
    institutionId: uuid('institution_id'),
    districtId: uuid('district_id'),
    severity: text('severity').notNull(),
    reasonEn: text('reason_en').notNull(),
    reasonHi: text('reason_hi').notNull(),
    evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull().default({}),
    caseId: uuid('case_id'),
    suppressed: boolean('suppressed').notNull().default(false),
    ...timestamps,
  },
  (t) => [index('alerts_subject_idx').on(t.subjectType, t.subjectId, t.type)],
);

export const cases = pgTable(
  'cases',
  {
    id: pk(),
    alertId: uuid('alert_id').notNull(),
    type: text('type').notNull(),
    subjectType: text('subject_type').notNull(),
    subjectId: uuid('subject_id').notNull(),
    athleteId: uuid('athlete_id'),
    institutionId: uuid('institution_id'),
    districtId: uuid('district_id'),
    severity: text('severity').notNull(),
    ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    ownerPositionId: uuid('owner_position_id'),
    ownerRole: text('owner_role').notNull(),
    escalationLevel: integer('escalation_level').notNull().default(0),
    state: text('state').$type<CaseState>().notNull().default('new'),
    deadlineAt: ts('deadline_at').notNull(),
    snoozedUntil: ts('snoozed_until'),
    snoozeReason: text('snooze_reason'),
    outcomeCode: text('outcome_code'),
    dismissReasonCode: text('dismiss_reason_code'),
    closedAt: ts('closed_at'),
    usefulness: text('usefulness').$type<'useful' | 'not_useful' | null>(),
    usefulnessReason: text('usefulness_reason'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('cases_owner_idx').on(t.ownerUserId, t.state),
    index('cases_subject_idx').on(t.subjectId, t.type, t.state),
    /** One open case per subject and alert type (FR-ALR-03); repeats attach to it as suppressed alerts. */
    uniqueIndex('cases_one_open_idx')
      .on(t.subjectType, t.subjectId, t.type)
      .where(sql`state in ('new', 'acknowledged', 'action_planned', 'follow_up_due')`),
    index('cases_deadline_idx').on(t.state, t.deadlineAt),
  ],
);

export const caseEvents = pgTable(
  'case_events',
  {
    id: pk(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    byUserId: uuid('by_user_id'),
    fromState: text('from_state'),
    toState: text('to_state'),
    kind: text('kind').notNull(),
    note: text('note'),
    data: jsonb('data').$type<Record<string, unknown>>(),
    ...timestamps,
  },
  (t) => [index('case_events_case_idx').on(t.caseId)],
);

export const interventions = pgTable(
  'interventions',
  {
    id: pk(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id, { onDelete: 'cascade' }),
    typeCode: text('type_code').notNull(),
    ownerUserId: uuid('owner_user_id'),
    dueOn: date('due_on', { mode: 'string' }),
    notes: text('notes'),
    followUpOn: date('follow_up_on', { mode: 'string' }),
    followUpResultId: uuid('follow_up_result_id'),
    status: text('status').$type<'planned' | 'done' | 'cancelled'>().notNull().default('planned'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('interventions_case_id_idx').on(t.caseId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: pk(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channel: text('channel').$type<'in_app' | 'push' | 'sms' | 'whatsapp' | 'email'>().notNull(),
    template: text('template').notNull(),
    institutionId: uuid('institution_id'),
    params: jsonb('params').$type<Record<string, string | number>>().notNull().default({}),
    title: text('title').notNull(),
    body: text('body').notNull(),
    link: text('link'),
    status: text('status')
      .$type<'queued' | 'held' | 'sent' | 'failed' | 'read'>()
      .notNull()
      .default('queued'),
    scheduledFor: ts('scheduled_for'),
    sentAt: ts('sent_at'),
    readAt: ts('read_at'),
    error: text('error'),
    ...timestamps,
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.readAt)],
);

export const messageLog = pgTable('message_log', {
  id: pk(),
  channel: text('channel').notNull(),
  recipient: text('recipient').notNull(),
  template: text('template').notNull(),
  body: text('body').notNull(),
  provider: text('provider').notNull(),
  providerRef: text('provider_ref'),
  status: text('status').notNull(),
  ...timestamps,
});

export const messagingOptOuts = pgTable('messaging_opt_outs', {
  id: pk(),
  phone: text('phone').notNull(),
  channel: text('channel').notNull(),
  ...timestamps,
});
