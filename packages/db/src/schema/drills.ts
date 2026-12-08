import { index, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import type { DrillRule } from '@khel/core/video/drill-rule';
import { pk, timestamps } from './_common';
import { positions, users } from './identity';

/** Saved protocols contain movement rules only. Athlete footage stays on the review device. */
export const cameraDrills = pgTable(
  'camera_drills',
  {
    id: pk(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    positionId: uuid('position_id')
      .notNull()
      .references(() => positions.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    rule: jsonb('rule').$type<DrillRule>().notNull(),
    ...timestamps,
  },
  (t) => [
    index('camera_drills_owner_idx').on(t.ownerId, t.positionId),
    index('camera_drills_position_idx').on(t.positionId),
  ],
);
