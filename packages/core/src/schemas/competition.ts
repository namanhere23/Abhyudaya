import { z } from 'zod';
import { COMPETITION_LEVELS } from '../codes';
import { EVIDENCE_MAX_BYTES, EVIDENCE_MIME_TYPES } from './assessment';
import { isoDateSchema } from './registry';

/** Competitions, results, bouts and sheet extraction (PRD §12.4, FR-CMP-01…06). */

export const MEDALS = ['gold', 'silver', 'bronze'] as const;
export type Medal = (typeof MEDALS)[number];
export const BOUT_OUTCOMES = ['win', 'loss', 'draw'] as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const optText = (max: number) => z.string().trim().max(max).nullable().optional();

export const competitionInputSchema = z
  .object({
    name: text(200),
    nameHi: optText(200),
    organiser: optText(200),
    level: z.enum(COMPETITION_LEVELS),
    stream: z.string().trim().min(1).max(40).default('open'),
    sportId: z.uuid(),
    ageCategories: z.array(z.string().trim().min(1).max(20)).max(20).default([]),
    startOn: isoDateSchema,
    endOn: isoDateSchema,
    venue: optText(200),
    districtId: z.uuid().nullable().optional(),
  })
  .refine((c) => c.endOn >= c.startOn, { path: ['endOn'], message: 'Ends before it starts' });
export type CompetitionInput = z.infer<typeof competitionInputSchema>;

export const competitionDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: optText(500),
});

/** One competition result; also the offline sync payload (entity `competition_result`). */
export const competitionResultPayloadSchema = z
  .object({
    id: z.uuid(),
    competitionId: z.uuid(),
    athleteId: z.uuid(),
    eventId: z.uuid(),
    ageCategory: optText(20),
    round: z.string().trim().min(1).max(40).default('final'),
    /** Time in seconds, distance in metres, points: in the event's unit. Null for a placing-only result. */
    performance: z.number().finite().nonnegative().nullable().optional(),
    rank: z.number().int().min(1).max(10000).nullable().optional(),
    medal: z.enum(MEDALS).nullable().optional(),
    fieldSize: z.number().int().min(1).max(10000).nullable().optional(),
    wind: z.number().min(-20).max(20).nullable().optional(),
    /** A correction: the result this one replaces (append-only). */
    supersedesId: z.uuid().nullable().optional(),
  })
  .refine((r) => r.performance != null || r.rank != null, {
    path: ['performance'],
    message: 'Give a performance or a placing',
  });
export type CompetitionResultPayload = z.infer<typeof competitionResultPayloadSchema>;

export const competitionResultBatchSchema = z.object({
  results: z.array(competitionResultPayloadSchema).min(1).max(500),
});

export const verifyDecisionSchema = z.object({
  decision: z.enum(['verified', 'rejected']),
  note: optText(500),
});
export const bulkVerifySchema = verifyDecisionSchema.extend({
  ids: z.array(z.uuid()).min(1).max(500),
});

export const boutInputSchema = z
  .object({
    id: z.uuid(),
    competitionId: z.uuid().nullable().optional(),
    athleteId: z.uuid(),
    opponentAthleteId: z.uuid().nullable().optional(),
    opponentName: optText(200),
    round: optText(40),
    score: optText(40),
    outcome: z.enum(BOUT_OUTCOMES),
    boutDate: isoDateSchema,
  })
  .refine((b) => b.opponentAthleteId || b.opponentName, {
    path: ['opponentName'],
    message: 'Name the opponent',
  })
  .refine((b) => b.opponentAthleteId !== b.athleteId, {
    path: ['opponentAthleteId'],
    message: 'An athlete cannot meet themselves',
  });
export type BoutInput = z.infer<typeof boutInputSchema>;

/** Result sheets: the evidence types plus CSV and text exports. */
export const SHEET_MIME_TYPES = [...EVIDENCE_MIME_TYPES, 'text/csv', 'text/plain'] as const;

export const sheetUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(SHEET_MIME_TYPES),
  dataBase64: z
    .string()
    .min(4)
    .max(Math.ceil((EVIDENCE_MAX_BYTES * 4) / 3) + 4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Not base64'),
  /** The event every row is for, when the sheet is for one event. */
  eventId: z.uuid().nullable().optional(),
  ageCategory: optText(20),
});

/** The reviewer's decision on one extracted row; confirming needs the athlete and the event. */
export const extractionRowReviewSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'rejected']),
  athleteId: z.uuid().nullable().optional(),
  eventId: z.uuid().nullable().optional(),
  performance: z.number().finite().nonnegative().nullable().optional(),
  rank: z.number().int().min(1).nullable().optional(),
  medal: z.enum(MEDALS).nullable().optional(),
});
