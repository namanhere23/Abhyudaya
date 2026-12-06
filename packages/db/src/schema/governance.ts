import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Role } from '@khel/core';
import { isDemo, pk, timestamps, ts } from './_common';

/**
 * Permission matrix (PRD §20.3) as data. `rule` is one of:
 * own | inst | dist | div | state | read_only | approve | edit | own_only
 */
export const capabilityGrants = pgTable(
  'capability_grants',
  {
    id: pk(),
    role: text('role').$type<Role>().notNull(),
    capability: text('capability').notNull(),
    rule: text('rule').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('capability_role_cap').on(t.role, t.capability)],
);

/** Every configurable threshold, weight and business rule (AGENTS.md "No hardcoding"). */
export const configSettings = pgTable('config_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  category: text('category').notNull(),
  description: text('description'),
  version: integer('version').notNull().default(1),
  updatedBy: uuid('updated_by'),
  ...timestamps,
});

export const configChanges = pgTable('config_changes', {
  id: pk(),
  key: text('key').notNull(),
  oldValue: jsonb('old_value'),
  newValue: jsonb('new_value'),
  reason: text('reason').notNull(),
  changedBy: uuid('changed_by'),
  ...timestamps,
});

/** Per-institution feature flags (e.g. video measurement at pilot sites). */
export const institutionFlags = pgTable(
  'institution_flags',
  {
    id: pk(),
    institutionId: uuid('institution_id').notNull(),
    key: text('key').notNull(),
    value: jsonb('value').notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('inst_flag_key').on(t.institutionId, t.key)],
);

/** Hash-chained, append-only audit log (FR-ADM-03). */
export const auditEvents = pgTable(
  'audit_events',
  {
    seq: bigint('seq', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    at: ts('at').notNull().defaultNow(),
    actorUserId: uuid('actor_user_id'),
    actorRole: text('actor_role'),
    action: text('action').notNull(),
    objectType: text('object_type').notNull(),
    objectId: text('object_id'),
    deviceId: text('device_id'),
    ip: text('ip'),
    details: jsonb('details').$type<Record<string, unknown>>(),
    prevHash: text('prev_hash').notNull(),
    hash: text('hash').notNull(),
    isDemo: isDemo(),
  },
  (t) => [index('audit_object_idx').on(t.objectType, t.objectId), index('audit_actor_idx').on(t.actorUserId)],
);

export const idempotencyKeys = pgTable('idempotency_keys', {
  key: text('key').primaryKey(),
  userId: uuid('user_id'),
  method: text('method').notNull(),
  path: text('path').notNull(),
  statusCode: integer('status_code').notNull(),
  response: jsonb('response'),
  ...timestamps,
});

/** Reason codes, intervention types, outcome codes … (FR-ADM-02 master data). */
export const reasonCodes = pgTable(
  'reason_codes',
  {
    id: pk(),
    category: text('category').notNull(),
    code: text('code').notNull(),
    labelEn: text('label_en').notNull(),
    labelHi: text('label_hi').notNull(),
    active: boolean('active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex('reason_cat_code').on(t.category, t.code)],
);

export const consentNotices = pgTable('consent_notices', {
  version: text('version').primaryKey(),
  titleEn: text('title_en').notNull(),
  titleHi: text('title_hi').notNull(),
  bodyEn: text('body_en').notNull(),
  bodyHi: text('body_hi').notNull(),
  effectiveFrom: text('effective_from').notNull(),
  ...timestamps,
});

export const grievances = pgTable('grievances', {
  id: pk(),
  ackNumber: text('ack_number').notNull().unique(),
  submittedByUserId: uuid('submitted_by_user_id'),
  submitterName: text('submitter_name').notNull(),
  submitterPhone: text('submitter_phone'),
  category: text('category').notNull(),
  description: text('description').notNull(),
  subjectType: text('subject_type'),
  subjectId: uuid('subject_id'),
  institutionId: uuid('institution_id'),
  districtId: uuid('district_id'),
  handlerUserId: uuid('handler_user_id'),
  status: text('status').notNull().default('open'),
  dueAt: ts('due_at').notNull(),
  resolution: text('resolution'),
  resolvedAt: ts('resolved_at'),
  isDemo: isDemo(),
  ...timestamps,
});

/** Data-principal requests under the DPDP Act (FR-ADM-05). */
export const dprRequests = pgTable('dpr_requests', {
  id: pk(),
  kind: text('kind').notNull(),
  athleteId: uuid('athlete_id'),
  requestedByUserId: uuid('requested_by_user_id'),
  requesterName: text('requester_name').notNull(),
  details: text('details'),
  status: text('status').notNull().default('open'),
  dueAt: ts('due_at').notNull(),
  closedAt: ts('closed_at'),
  response: text('response'),
  handledBy: uuid('handled_by'),
  isDemo: isDemo(),
  ...timestamps,
});

/** Uploaded evidence, photos, sheets, generated reports (bytes live in the storage adapter). */
export const files = pgTable('files', {
  id: pk(),
  kind: text('kind').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  storageKey: text('storage_key').notNull(),
  sha256: text('sha256'),
  uploadedBy: uuid('uploaded_by'),
  retentionUntil: ts('retention_until'),
  isDemo: isDemo(),
  ...timestamps,
});

export const outbox = pgTable(
  'outbox',
  {
    id: pk(),
    topic: text('topic').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    availableAt: ts('available_at').notNull().defaultNow(),
    processedAt: ts('processed_at'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    ...timestamps,
  },
  (t) => [index('outbox_pending_idx').on(t.processedAt, t.availableAt)],
);

/** Idempotent sync push receipts keyed by the client-generated record id (ADR-0002). */
export const syncReceipts = pgTable('sync_receipts', {
  clientId: text('client_id').primaryKey(),
  userId: uuid('user_id').notNull(),
  deviceId: uuid('device_id'),
  entity: text('entity').notNull(),
  op: text('op').notNull(),
  status: text('status').notNull(),
  response: jsonb('response'),
  ...timestamps,
});

export const savedViews = pgTable('saved_views', {
  id: pk(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  path: text('path').notNull(),
  filters: jsonb('filters').$type<Record<string, unknown>>().notNull().default({}),
  isDefault: boolean('is_default').notNull().default(false),
  ...timestamps,
});
