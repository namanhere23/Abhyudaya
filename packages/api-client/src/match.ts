import type { ApiClient } from './index';
import type {
  CourtDefinition,
  MatchAnalysis,
  MatchDetection,
  MatchFinding,
  MatchObservations,
  MatchSettings,
  Point,
} from '@khel/core';

/* ------------------------------ match analysis (P25) ------------------------------ */

export interface MatchSetup {
  courts: Record<string, CourtDefinition>;
  detection: MatchDetection;
  settings: MatchSettings;
  poseModel: { modelUrl: string; wasmUrl: string; version: string };
  retentionDays: number;
  /** Whether AI coaching insights can be written (the server has a model key). */
  insights: boolean;
  /** Until the field validation gates pass, results say their numbers are estimates (`video.match_pilot`). */
  pilot: boolean;
}

export interface MatchAthleteRef {
  id: string;
  name: string;
  nameHi: string | null;
  humanId: string;
}

export interface MatchSummary {
  id: string;
  title: string;
  sportCode: string;
  courtCode: string;
  recordedOn: string | null;
  durationS: number;
  status: 'draft' | 'confirmed';
  confidence: number;
  players: number;
  athletes: MatchAthleteRef[];
  mine: boolean;
  createdAt: string;
}

export interface MatchParticipant {
  playerKey: string;
  team: 'A' | 'B';
  handedness: 'right' | 'left';
  /** Null when not linked, or linked to an athlete outside the viewer's scope. */
  athlete: MatchAthleteRef | null;
  linked: boolean;
}

export interface MatchDetail {
  id: string;
  title: string;
  sportCode: string;
  courtCode: string;
  recordedOn: string | null;
  status: 'draft' | 'confirmed';
  confirmedAt: string | null;
  createdAt: string;
  retentionUntil: string;
  mine: boolean;
  modelVersion: string;
  width: number;
  height: number;
  court: CourtDefinition | null;
  clicks: Record<string, Point>;
  analysis: MatchAnalysis;
  participants: MatchParticipant[];
  findings: MatchFinding[];
}

export interface MatchParticipantInput {
  playerKey: string;
  athleteId?: string | null;
  handedness?: 'right' | 'left';
}

export interface MatchCreateInput {
  courtCode: string;
  title: string;
  recordedOn?: string;
  clicks: Record<string, Point>;
  observations: MatchObservations;
  participants?: MatchParticipantInput[];
}

export interface MatchInsights {
  insights: {
    summary: string;
    players: { player: string; strengths: string; focus: string; drill: string }[];
    team: string | null;
  };
  model: string;
  generatedAt: string;
}

export function matchApi(c: ApiClient) {
  return {
    setup: () => c.get<MatchSetup>('/match/setup'),
    list: () => c.get<MatchSummary[]>('/match-analyses'),
    get: (id: string) => c.get<MatchDetail>(`/match-analyses/${id}`),
    create: (body: MatchCreateInput) => c.post<MatchDetail>('/match-analyses', body),
    relabel: (id: string, participants: MatchParticipantInput[]) =>
      c.put<MatchDetail>(`/match-analyses/${id}/participants`, { participants }),
    confirm: (id: string) => c.post<MatchDetail>(`/match-analyses/${id}/confirm`),
    insights: (id: string, lang: 'en' | 'hi') =>
      c.post<MatchInsights>(`/match-analyses/${id}/insights`, { lang }),
    remove: (id: string) => c.delete<void>(`/match-analyses/${id}`),
  };
}
export type MatchApi = ReturnType<typeof matchApi>;
