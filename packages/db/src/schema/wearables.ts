import {
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { WearableMetric, WearableSource } from '@khel/core';
import { pk, timestamps, ts } from './_common';
import { athletes } from './registry';

export const wearableConnections = pgTable('wearable_connections', {
  id: pk(),
  athleteId: uuid('athlete_id')
    .notNull()
    .unique()
    .references(() => athletes.id, { onDelete: 'cascade' }),
  source: text('source').$type<WearableSource>().notNull(),
  notice: text('notice').notNull(),
  metrics: jsonb('metrics').$type<WearableMetric[]>().notNull(),
  reviewPending: boolean('review_pending').notNull().default(false),
  nativeDeviceId: uuid('native_device_id'),
  nativeSnapshot: ts('native_snapshot'),
  coach: boolean('coach').notNull(),
  regional: boolean('regional').notNull(),
  ...timestamps,
});
export const wearableReadings = pgTable(
  'wearable_readings',
  {
    id: pk(),
    connectionId: uuid('connection_id')
      .notNull()
      .references(() => wearableConnections.id, { onDelete: 'cascade' }),
    date: date('local_date').notNull(),
    metric: text('metric').$type<WearableMetric>().notNull(),
    revision: integer('revision').notNull(),
    value: doublePrecision('value'),
    ...timestamps,
  },
  (t) => [uniqueIndex('wearable_reading_revision_idx').on(t.connectionId, t.date, t.metric, t.revision)],
);

export const wearableCredentials = pgTable('wearable_credentials', {
  id: pk(),
  connectionId: uuid('connection_id')
    .notNull()
    .unique()
    .references(() => wearableConnections.id, { onDelete: 'cascade' }),
  challenge: text('challenge'),
  refreshCipher: text('refresh_cipher'),
  accountHash: text('account_hash').unique(),
  refreshDue: ts('refresh_due'),
  generation: integer('generation').notNull().default(0),
  ...timestamps,
});
