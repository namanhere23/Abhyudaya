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
import type { AttendanceStatus } from '@khel/core';
import { pk, syncColumns, timestamps, ts } from './_common';
import { athletes, coaches, sports, squads } from './registry';

export const sessionTemplates = pgTable('session_templates', {
  id: pk(),
  sportId: uuid('sport_id').references(() => sports.id),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameHi: text('name_hi').notNull(),
  typeTags: jsonb('type_tags').$type<string[]>().notNull().default([]),
  defaultMinutes: integer('default_minutes').notNull().default(90),
  defaultRpe: integer('default_rpe').notNull().default(5),
  ...timestamps,
});

export const trainingSessions = pgTable(
  'training_sessions',
  {
    id: pk(),
    squadId: uuid('squad_id')
      .notNull()
      .references(() => squads.id, { onDelete: 'cascade' }),
    coachId: uuid('coach_id').references(() => coaches.id, { onDelete: 'set null' }),
    sessionDate: date('session_date', { mode: 'string' }).notNull(),
    startTime: text('start_time'),
    plannedMinutes: integer('planned_minutes'),
    actualMinutes: integer('actual_minutes').notNull(),
    templateId: uuid('template_id').references(() => sessionTemplates.id),
    typeTags: jsonb('type_tags').$type<string[]>().notNull().default([]),
    squadRpe: doublePrecision('squad_rpe').notNull(),
    /** session RPE × minutes (FR-TRN-03) */
    load: doublePrecision('load').notNull(),
    notes: text('notes'),
    source: text('source').$type<'manual' | 'voice' | 'import'>().notNull().default('manual'),
    enteredBy: uuid('entered_by'),
    deviceId: uuid('device_id'),
    approvalStatus: text('approval_status')
      .$type<'not_required' | 'pending' | 'approved' | 'rejected'>()
      .notNull()
      .default('not_required'),
    approvedBy: uuid('approved_by'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    index('training_sessions_coach_id_idx').on(t.coachId),
    index('sessions_squad_date_idx').on(t.squadId, t.sessionDate),
  ],
);

export const attendance = pgTable(
  'attendance',
  {
    id: pk(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => trainingSessions.id, { onDelete: 'cascade' }),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    status: text('status').$type<AttendanceStatus>().notNull(),
    reason: text('reason'),
    rpe: doublePrecision('rpe'),
    isGuest: integer('is_guest').notNull().default(0),
    updatedBy: uuid('updated_by'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('attendance_session_athlete').on(t.sessionId, t.athleteId),
    index('attendance_athlete_idx').on(t.athleteId),
  ],
);

export const injuries = pgTable(
  'injuries',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    bodyArea: text('body_area').notNull(),
    type: text('type').notNull(),
    trainingImpact: text('training_impact').$type<'full' | 'modified' | 'none'>().notNull(),
    expectedReturnOn: date('expected_return_on', { mode: 'string' }),
    returnedOn: date('returned_on', { mode: 'string' }),
    /** Restricted: visible to medical roles only (FR-TRN-06). */
    medicalNotes: text('medical_notes'),
    reportedBy: uuid('reported_by'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [index('injuries_athlete_idx').on(t.athleteId)],
);

export const wellnessCheckins = pgTable(
  'wellness_checkins',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    checkinDate: date('checkin_date', { mode: 'string' }).notNull(),
    sleep: integer('sleep').notNull(),
    fatigue: integer('fatigue').notNull(),
    soreness: integer('soreness').notNull(),
    stress: integer('stress').notNull(),
    mood: integer('mood').notNull(),
    redFlag: integer('red_flag').notNull().default(0),
    note: text('note'),
    followedUpBy: uuid('followed_up_by'),
    followedUpAt: ts('followed_up_at'),
    ...syncColumns(),
    ...timestamps,
  },
  (t) => [uniqueIndex('wellness_athlete_date').on(t.athleteId, t.checkinDate)],
);
