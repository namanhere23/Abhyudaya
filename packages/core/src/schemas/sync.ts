import { z } from 'zod';
import type { NormRow } from '../assessment/norms';
import { ATTENDANCE_STATUSES, MEASUREMENT_METHODS } from '../codes';
import { competitionResultPayloadSchema } from './competition';
import { isoDateSchema } from './registry';

/**
 * Offline sync contract (ADR-0002), shared by the API, the mobile engine and the web PWA queue.
 * Record ids are client-generated UUID v7, so a record created offline keeps its id for life.
 */

/** Entities a device may write while offline. Later phases add more. */
export const SYNC_WRITE_ENTITIES = [
  'training_session',
  'attendance',
  'result',
  'competition_result',
] as const;
export type SyncWriteEntity = (typeof SYNC_WRITE_ENTITIES)[number];

/** Entities a device may receive, keyed by the table they come from. */
export const SYNC_READ_ENTITIES = [
  'institutions',
  'squads',
  'squad_coaches',
  'coaches',
  'athletes',
  'enrolments',
  'training_sessions',
  'attendance',
  'assessment_events',
  'results',
  'progress_status',
  'metric_scores',
  'goals',
  'competition_results',
] as const;
export type SyncReadEntity = (typeof SYNC_READ_ENTITIES)[number];

/** The table a written entity's rows are pulled from, so a device can match writes to pulled rows. */
export const SYNC_WRITE_TABLE = {
  training_session: 'training_sessions',
  attendance: 'attendance',
  result: 'results',
  competition_result: 'competition_results',
} as const satisfies Record<SyncWriteEntity, SyncReadEntity>;

export const trainingSessionPayloadSchema = z.object({
  id: z.uuid(),
  squadId: z.uuid(),
  sessionDate: isoDateSchema,
  startTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Use HH:MM')
    .nullable()
    .optional(),
  plannedMinutes: z.number().int().min(0).max(600).nullable().optional(),
  actualMinutes: z.number().int().min(0).max(600),
  typeTags: z.array(z.string().min(1).max(40)).max(10).default([]),
  squadRpe: z.number().min(0).max(10),
  notes: z.string().max(2000).nullable().optional(),
  source: z.enum(['manual', 'voice', 'import']).default('manual'),
});
export type TrainingSessionPayload = z.infer<typeof trainingSessionPayloadSchema>;

export const attendancePayloadSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  athleteId: z.uuid(),
  status: z.enum(ATTENDANCE_STATUSES),
  reason: z.string().max(500).nullable().optional(),
  rpe: z.number().min(0).max(10).nullable().optional(),
});
export type AttendancePayload = z.infer<typeof attendancePayloadSchema>;

export const resultPayloadSchema = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  testVersionId: z.uuid(),
  eventId: z.uuid().nullable().optional(),
  attempts: z.array(z.number().finite()).max(10),
  method: z.enum(MEASUREMENT_METHODS),
  measuredOn: isoDateSchema,
  status: z.enum(['valid', 'absent', 'injured', 'invalid']).default('valid'),
  statusReason: z.string().max(500).nullable().optional(),
  /** A correction: the result this one replaces (append-only, PRD FR-ASM). */
  supersedesId: z.uuid().nullable().optional(),
  /**
   * The tester re-checked an unusual value and confirms it: outside the plausibility band, or a change from
   * the last result of more than the configured number of typical errors (FR-ASM-04).
   */
  confirmedOutlier: z.boolean().default(false),
});
export type ResultPayload = z.infer<typeof resultPayloadSchema>;

export const SYNC_PAYLOAD_SCHEMAS = {
  training_session: trainingSessionPayloadSchema,
  attendance: attendancePayloadSchema,
  result: resultPayloadSchema,
  competition_result: competitionResultPayloadSchema,
} as const satisfies Record<SyncWriteEntity, z.ZodType>;

export const syncPushRecordSchema = z.object({
  /** Idempotency key for this write; replays return the first outcome. */
  clientId: z.uuid(),
  entity: z.enum(SYNC_WRITE_ENTITIES),
  op: z.enum(['upsert']),
  /** Validated against the entity's payload schema by the server, per record. */
  payload: z.record(z.string(), z.unknown()),
  /** The server version the device last saw (updates only). */
  baseVersion: z.number().int().min(1).nullable().optional(),
  /** Device clock at the time of the write: kept for audit, never trusted for ordering. */
  deviceTime: z.iso.datetime({ offset: true }).optional(),
});
export type SyncPushRecord = z.infer<typeof syncPushRecordSchema>;

export const syncPushRequestSchema = z.object({
  batch: z.array(syncPushRecordSchema).min(1).max(500),
});
export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>;

export const SYNC_OUTCOMES = ['accepted', 'conflict', 'rejected'] as const;
export type SyncOutcome = (typeof SYNC_OUTCOMES)[number];

export const syncPushResultSchema = z.object({
  clientId: z.uuid(),
  status: z.enum(SYNC_OUTCOMES),
  /** Stable machine code for rejections and conflicts, e.g. `out_of_scope`, `implausible`. */
  code: z.string().optional(),
  message: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  version: z.number().int().optional(),
  /** On conflict: the server's current row, so the device can replace its copy. */
  server: z.record(z.string(), z.unknown()).optional(),
  replay: z.boolean().optional(),
});
export type SyncPushResult = z.infer<typeof syncPushResultSchema>;

export const syncPushResponseSchema = z.object({ results: z.array(syncPushResultSchema) });
export type SyncPushResponse = z.infer<typeof syncPushResponseSchema>;

export const syncChangeSchema = z.object({
  entity: z.enum(SYNC_READ_ENTITIES),
  id: z.uuid(),
  seq: z.number().int(),
  op: z.enum(['upsert', 'delete']),
  data: z.record(z.string(), z.unknown()).optional(),
});
export type SyncChange = z.infer<typeof syncChangeSchema>;

export const syncPullQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(2000).optional(),
});

export const syncPullResponseSchema = z.object({
  changes: z.array(syncChangeSchema),
  cursor: z.string(),
  hasMore: z.boolean(),
  /** The user's scope changed: drop every pulled row (keep unsent writes) and pull from the start. */
  reset: z.boolean(),
  serverTime: z.string(),
});
export type SyncPullResponse = z.infer<typeof syncPullResponseSchema>;

/** A current test version as a device needs it offline (instant scoring and plausibility). */
export interface ReferenceTest {
  id: string;
  testCode: string;
  version: number;
  nameEn: string;
  nameHi: string;
  quality: string;
  unit: string;
  direction: 'higher' | 'lower';
  decimals: number;
  attempts: number;
  scoringRule: 'best' | 'mean' | 'last';
  plausibility: { sex?: string[]; ageMin: number; ageMax: number; min: number; max: number }[];
  typicalError: number;
  minAge: number;
  maxAge: number;
  sportCodes: string[];
  methods: string[];
  isGrowth: boolean;
  protocolEn: string;
  protocolHi: string;
  sortOrder: number;
}

/** `GET /sync/reference`: what a device needs offline besides the user's rows. */
export interface SyncReferencePack {
  tests: ReferenceTest[];
  /** Active batteries with their tests, so the phone picks each athlete's battery offline (FR-ASM-02). */
  batteries: ReferenceBattery[];
  /** Rows of the active norm version, for percentiles in instant feedback (empty until norms are fitted). */
  norms: NormRow[];
  /** Active codes of the categories screens use offline, in display order. */
  reasonCodes: ReferenceReasonCode[];
  settings: Record<string, unknown>;
  /** Code of the active norm version (null before the first analytics run). */
  normVersion?: string | null;
  /** The headline performance metrics, in display order. */
  metrics?: ReferenceMetric[];
  /** Approved competitions in the device window, for offline result entry (P12). */
  competitions?: ReferenceCompetition[];
  /** Events of every sport, for offline result entry. */
  sportEvents?: ReferenceSportEvent[];
}

export interface ReferenceCompetition {
  id: string;
  name: string;
  nameHi: string | null;
  level: string;
  sportId: string;
  ageCategories: string[];
  startOn: string;
  endOn: string;
  venue: string | null;
}

export interface ReferenceSportEvent {
  id: string;
  sportId: string;
  code: string;
  name: string;
  nameHi: string;
  unit: string;
  direction: string;
}

export interface ReferenceMetric {
  code: string;
  nameEn: string;
  nameHi: string;
  icon: string;
  colorToken: string;
  displayOrder: number;
}

export interface ReferenceBattery {
  id: string;
  code: string;
  nameEn: string;
  nameHi: string;
  sportId: string | null;
  sex: string | null;
  ageMin: number;
  ageMax: number;
  priority: number;
  active: boolean;
  tests: string[];
}

export interface ReferenceReasonCode {
  category: string;
  code: string;
  labelEn: string;
  labelHi: string;
}
