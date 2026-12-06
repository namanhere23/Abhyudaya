import { boolean, doublePrecision, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { pk } from './_common';

export const divisions = pgTable('divisions', {
  id: pk(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  nameHi: text('name_hi'),
});

export const districts = pgTable('districts', {
  id: pk(),
  /** Stable internal code (e.g. UP-LKO). Official LGD codes are loaded from the LGD directory [C]. */
  code: text('code').notNull().unique(),
  lgdCode: text('lgd_code').unique(),
  name: text('name').notNull(),
  nameHi: text('name_hi'),
  divisionId: uuid('division_id')
    .notNull()
    .references(() => divisions.id),
  isAspirational: boolean('is_aspirational').notNull().default(false),
  /** Approximate district HQ coordinates for the geometry-free dot map (FR-DSH-08). */
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
});

export const blocks = pgTable('blocks', {
  id: pk(),
  code: text('code').notNull().unique(),
  lgdCode: text('lgd_code').unique(),
  name: text('name').notNull(),
  nameHi: text('name_hi'),
  districtId: uuid('district_id')
    .notNull()
    .references(() => districts.id),
});
