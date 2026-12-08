import { index, integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { pk, timestamps, ts } from './_common';
import { users } from './identity';
import { athletes } from './registry';

/** An athlete's coaching history travels with the athlete. Private drafts remain with the author. */
export const athleteHandovers = pgTable(
  'athlete_handovers',
  {
    id: pk(),
    athleteId: uuid('athlete_id')
      .notNull()
      .references(() => athletes.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    worked: text('worked').notNull(),
    tried: text('tried').notNull(),
    checkNext: text('check_next').notNull(),
    publishedAt: ts('published_at'),
    version: integer('version').notNull().default(1),
    ...timestamps,
  },
  (t) => [index('athlete_handovers_subject_idx').on(t.athleteId, t.createdAt)],
);

export const handoverReceipts = pgTable(
  'handover_receipts',
  {
    id: pk(),
    handoverId: uuid('handover_id')
      .notNull()
      .references(() => athleteHandovers.id, { onDelete: 'cascade' }),
    readerId: uuid('reader_id')
      .notNull()
      .references(() => users.id),
    ...timestamps,
  },
  (t) => [uniqueIndex('handover_receipts_reader_idx').on(t.handoverId, t.readerId)],
);
