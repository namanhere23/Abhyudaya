import { z } from 'zod';
import { COMPETITION_LEVELS, VERIFICATION_STATES } from '@khel/core';

const level = z.enum(COMPETITION_LEVELS);
const status = z.enum(['proposed', 'approved', 'rejected']);
const verification = z.enum(VERIFICATION_STATES);
const medal = z.enum(['gold', 'silver', 'bronze']).nullable();

export const calendarQuery = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  sportId: z.uuid().optional(),
  level: level.optional(),
  status: status.optional(),
});

export const competitionView = z.object({
  id: z.uuid(),
  name: z.string(),
  nameHi: z.string().nullable(),
  organiser: z.string().nullable(),
  level,
  stream: z.string(),
  sportId: z.uuid(),
  sportCode: z.string(),
  sportName: z.string(),
  sportNameHi: z.string(),
  headToHead: z.boolean(),
  ageCategories: z.array(z.string()),
  startOn: z.string(),
  endOn: z.string(),
  venue: z.string().nullable(),
  districtId: z.uuid().nullable(),
  districtName: z.string().nullable(),
  status,
  proposedBy: z.uuid().nullable(),
  version: z.number(),
  results: z.number(),
});
export const competitionDetail = competitionView.extend({ canDecide: z.boolean() });
export const competitionSaved = z.object({ id: z.uuid(), status, version: z.number() });

export const normalisedView = z
  .object({
    method: z.string(),
    groupSize: z.number(),
    percentile: z.number().nullable(),
    tableVersion: z.string().nullable(),
    points: z.number().nullable(),
  })
  .nullable();

export const resultView = z.object({
  id: z.uuid(),
  competitionId: z.uuid(),
  competitionName: z.string(),
  competitionNameHi: z.string().nullable(),
  level,
  startOn: z.string(),
  athleteId: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  sex: z.string(),
  eventId: z.uuid(),
  eventCode: z.string(),
  eventName: z.string(),
  eventNameHi: z.string(),
  ageCategory: z.string().nullable(),
  round: z.string(),
  performance: z.number().nullable(),
  unit: z.string().nullable(),
  rank: z.number().nullable(),
  medal,
  fieldSize: z.number().nullable(),
  verification,
  hasEvidence: z.boolean(),
  normalised: normalisedView,
  source: z.enum(['manual', 'extraction', 'import']),
  superseded: z.number(),
  supersedesId: z.uuid().nullable(),
  version: z.number(),
  /** How much the result counts in analytics, by verification state. */
  weight: z.number(),
});

export const resultSaved = z.object({
  id: z.uuid(),
  version: z.number(),
  verification,
  normalised: normalisedView,
});
export const batchSaved = z.object({ created: z.number(), ids: z.array(z.uuid()) });
export const verifyOutcome = z.object({
  verified: z.number(),
  results: z.array(
    z.object({ id: z.uuid(), status: z.enum(['done', 'skipped']), reason: z.string().optional() }),
  ),
});

export const athleteRecord = z.object({
  results: z.array(resultView),
  bouts: z.array(
    z.object({
      id: z.uuid(),
      competitionId: z.uuid().nullable(),
      competitionName: z.string().nullable(),
      opponentAthleteId: z.uuid().nullable(),
      opponentName: z.string().nullable(),
      round: z.string().nullable(),
      score: z.string().nullable(),
      outcome: z.enum(['win', 'loss', 'draw']),
      boutDate: z.string(),
      verification,
    }),
  ),
  ratings: z.array(
    z.object({
      sportId: z.uuid(),
      rating: z.number(),
      rd: z.number(),
      volatility: z.number(),
      periodEnd: z.string(),
      bouts: z.number(),
    }),
  ),
});

export const boutSaved = z.object({ id: z.uuid(), outcome: z.enum(['win', 'loss', 'draw']) });

const extractedRow = z.object({
  rowNo: z.number(),
  name: z.string(),
  dob: z.string().nullable().optional(),
  institution: z.string().nullable().optional(),
  event: z.string().nullable().optional(),
  performance: z.number().nullable().optional(),
  rank: z.number().nullable().optional(),
  medal: z.string().nullable().optional(),
  match: z
    .object({ athleteId: z.uuid(), humanId: z.string(), name: z.string(), score: z.number() })
    .nullable()
    .optional(),
  status: z.enum(['pending', 'confirmed', 'rejected']),
  corrected: z.record(z.string(), z.unknown()).optional(),
});

export const extractionView = z.object({
  id: z.uuid(),
  competitionId: z.uuid(),
  fileName: z.string(),
  status: z.enum(['queued', 'extracted', 'reviewing', 'completed', 'failed']),
  extractor: z.string(),
  rows: z.array(extractedRow),
  error: z.string().nullable(),
  createdAt: z.date(),
  completedAt: z.date().nullable(),
  events: z.array(
    z.object({ id: z.uuid(), code: z.string(), name: z.string(), nameHi: z.string(), unit: z.string() }),
  ),
});

export const extractionSummary = z.object({
  id: z.uuid(),
  fileName: z.string(),
  status: extractionView.shape.status,
  extractor: z.string(),
  error: z.string().nullable(),
  createdAt: z.date(),
  completedAt: z.date().nullable(),
});

export const sportEventView = z.object({
  id: z.uuid(),
  sportId: z.uuid(),
  code: z.string(),
  name: z.string(),
  nameHi: z.string(),
  unit: z.string(),
  direction: z.enum(['higher', 'lower']),
});
