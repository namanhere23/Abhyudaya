import { boolean, index, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { pk, timestamps, ts } from './_common';

/* ------------------------------ Dashboards and exports (P17) ------------------------------ */

/**
 * The KPI catalogue (FR-DSH-03): what each dashboard tile means, in both languages, its unit and which way
 * is better. Reference data, editable by administrators; the API computes each code's value.
 */
export const kpiDefinitions = pgTable('kpi_definitions', {
  code: text('code').primaryKey(),
  nameEn: text('name_en').notNull(),
  nameHi: text('name_hi').notNull(),
  definitionEn: text('definition_en').notNull(),
  definitionHi: text('definition_hi').notNull(),
  unit: text('unit').$type<'percent' | 'count' | 'score' | 'index'>().notNull(),
  better: text('better').$type<'higher' | 'lower'>(),
  /** Dashboard levels the tile appears on: state, division, district, institution, squad. */
  levels: jsonb('levels').$type<string[]>().notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  active: boolean('active').notNull().default(true),
  ...timestamps,
});

/**
 * Every export (FR-DSH-05): who asked, what, how many rows, and — above the configured size — the
 * Directorate's decision. The file is made only once the export may proceed.
 */
export const exportRequests = pgTable(
  'export_requests',
  {
    id: pk(),
    userId: uuid('user_id').notNull(),
    positionId: uuid('position_id').notNull(),
    dataset: text('dataset').notNull(),
    format: text('format').$type<'csv' | 'xlsx'>().notNull(),
    filters: jsonb('filters').$type<Record<string, unknown>>().notNull().default({}),
    rowCount: integer('row_count').notNull(),
    status: text('status').$type<'pending' | 'approved' | 'rejected' | 'ready'>().notNull(),
    reason: text('reason'),
    decidedBy: uuid('decided_by'),
    decidedAt: ts('decided_at'),
    decisionNote: text('decision_note'),
    fileId: uuid('file_id'),
    ...timestamps,
  },
  (t) => [
    index('export_requests_user_idx').on(t.userId, t.createdAt),
    index('export_requests_status_idx').on(t.status),
  ],
);
