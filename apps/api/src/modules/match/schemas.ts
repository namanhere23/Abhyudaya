import { z } from 'zod';
import { courtDefinitions, matchDetection, matchObservations, matchSettings } from '@khel/core';

/** Observations of a ten-minute clip at 60 frames a second stay well below this. */
export const MATCH_BODY_LIMIT = 24 * 1024 * 1024;

const point = z.tuple([z.number().finite(), z.number().finite()]);
const playerKey = z.string().regex(/^P\d{1,2}$/);

export const participantInput = z.object({
  playerKey,
  /** Linking a tracked player to an athlete needs scope over the athlete and their video consent. */
  athleteId: z.uuid().nullable().default(null),
  handedness: z.enum(['right', 'left']).default('right'),
});

export const matchCreateInput = z.object({
  courtCode: z.string().min(1).max(64),
  title: z.string().trim().min(1).max(120),
  recordedOn: z.iso.date().optional(),
  /** Court points clicked on the first frame, in video pixels. */
  clicks: z.record(z.string().max(64), point),
  observations: matchObservations,
  participants: z.array(participantInput).max(24).default([]),
});
export type MatchCreateInput = z.infer<typeof matchCreateInput>;

export const participantsInput = z.object({ participants: z.array(participantInput).max(24) });
export type ParticipantInput = z.infer<typeof participantInput>;

export const insightsInput = z.object({ lang: z.enum(['en', 'hi']).default('en') });

export const matchSetupView = z.object({
  courts: courtDefinitions,
  detection: matchDetection,
  settings: matchSettings,
  poseModel: z.object({ modelUrl: z.string(), wasmUrl: z.string(), version: z.string() }),
  retentionDays: z.number().int(),
  insights: z.boolean(),
  pilot: z.boolean(),
});

const athleteRef = z.object({
  id: z.uuid(),
  name: z.string(),
  nameHi: z.string().nullable(),
  humanId: z.string(),
});

export const matchSummaryView = z.object({
  id: z.uuid(),
  title: z.string(),
  sportCode: z.string(),
  courtCode: z.string(),
  recordedOn: z.string().nullable(),
  durationS: z.number(),
  status: z.enum(['draft', 'confirmed']),
  confidence: z.number(),
  players: z.number().int(),
  athletes: z.array(athleteRef),
  mine: z.boolean(),
  createdAt: z.string(),
});

export const participantView = z.object({
  playerKey,
  team: z.enum(['A', 'B']),
  handedness: z.enum(['right', 'left']),
  /** Null when the player is not linked, or linked to an athlete outside the viewer's scope. */
  athlete: athleteRef.nullable(),
  linked: z.boolean(),
});

export const matchFindingView = z.object({
  code: z.string(),
  player: z.string().optional(),
  value: z.number().optional(),
});

export const matchDetailView = z.object({
  id: z.uuid(),
  title: z.string(),
  sportCode: z.string(),
  courtCode: z.string(),
  recordedOn: z.string().nullable(),
  status: z.enum(['draft', 'confirmed']),
  confirmedAt: z.string().nullable(),
  createdAt: z.string(),
  retentionUntil: z.string(),
  mine: z.boolean(),
  modelVersion: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  /** The court as configured now, for drawing; null if it has since been removed. */
  court: z.record(z.string(), z.unknown()).nullable(),
  clicks: z.record(z.string(), point),
  /** The full analysis (MatchAnalysis in @khel/core). */
  analysis: z.record(z.string(), z.unknown()),
  participants: z.array(participantView),
  findings: z.array(matchFindingView),
});

const sentence = z.string().trim().min(1).max(700);
export const matchInsightsView = z.object({
  summary: sentence,
  players: z
    .array(z.object({ player: playerKey, strengths: sentence, focus: sentence, drill: sentence }))
    .max(24),
  team: sentence.nullable(),
});
export type MatchInsights = z.infer<typeof matchInsightsView>;

export const matchInsightsResponse = z.object({
  insights: matchInsightsView,
  model: z.string(),
  generatedAt: z.string(),
});
