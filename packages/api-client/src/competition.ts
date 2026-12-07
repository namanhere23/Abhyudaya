import type {
  BoutInput,
  CompetitionInput,
  CompetitionLevel,
  CompetitionResultPayload,
  Medal,
  Normalised,
  VerificationState,
} from '@khel/core';
import type { ApiClient } from './index';

export type CompetitionStatus = 'proposed' | 'approved' | 'rejected';

export interface Competition {
  id: string;
  name: string;
  nameHi: string | null;
  organiser: string | null;
  level: CompetitionLevel;
  stream: string;
  sportId: string;
  sportCode: string;
  sportName: string;
  sportNameHi: string;
  headToHead: boolean;
  ageCategories: string[];
  startOn: string;
  endOn: string;
  venue: string | null;
  districtId: string | null;
  districtName: string | null;
  status: CompetitionStatus;
  proposedBy: string | null;
  version: number;
  /** Live results entered so far. */
  results: number;
}

export interface CompetitionDetail extends Competition {
  canDecide: boolean;
}

export interface CompetitionResult {
  id: string;
  competitionId: string;
  competitionName: string;
  competitionNameHi: string | null;
  level: CompetitionLevel;
  startOn: string;
  athleteId: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  sex: string;
  eventId: string;
  eventCode: string;
  eventName: string;
  eventNameHi: string;
  ageCategory: string | null;
  round: string;
  performance: number | null;
  unit: string | null;
  rank: number | null;
  medal: Medal | null;
  fieldSize: number | null;
  verification: VerificationState;
  hasEvidence: boolean;
  normalised: Normalised | null;
  source: 'manual' | 'extraction' | 'import';
  superseded: number;
  supersedesId: string | null;
  version: number;
  /** How much the result counts in analytics, by verification state. */
  weight: number;
}

export interface SportEvent {
  id: string;
  sportId: string;
  code: string;
  name: string;
  nameHi: string;
  unit: string;
  direction: 'higher' | 'lower';
}

export interface VerifyOutcome {
  verified: number;
  results: { id: string; status: 'done' | 'skipped'; reason?: string }[];
}

export interface Bout {
  id: string;
  competitionId: string | null;
  competitionName: string | null;
  opponentAthleteId: string | null;
  opponentName: string | null;
  round: string | null;
  score: string | null;
  outcome: 'win' | 'loss' | 'draw';
  boutDate: string;
  verification: VerificationState;
}

export interface RatingPoint {
  sportId: string;
  rating: number;
  rd: number;
  volatility: number;
  periodEnd: string;
  bouts: number;
}

export interface CompetitionRecord {
  results: CompetitionResult[];
  bouts: Bout[];
  ratings: RatingPoint[];
}

export type ExtractionStatus = 'queued' | 'extracted' | 'reviewing' | 'completed' | 'failed';

export interface ExtractedRow {
  rowNo: number;
  name: string;
  dob?: string | null;
  institution?: string | null;
  event?: string | null;
  performance?: number | null;
  rank?: number | null;
  medal?: string | null;
  match?: { athleteId: string; humanId: string; name: string; score: number } | null;
  status: 'pending' | 'confirmed' | 'rejected';
  corrected?: {
    athleteId?: string | null;
    eventId?: string | null;
    ageCategory?: string | null;
    performance?: number | null;
    rank?: number | null;
    medal?: Medal | null;
  };
}

export interface Extraction {
  id: string;
  competitionId: string;
  fileName: string;
  status: ExtractionStatus;
  extractor: string;
  rows: ExtractedRow[];
  error: string | null;
  createdAt: string;
  completedAt: string | null;
  events: Pick<SportEvent, 'id' | 'code' | 'name' | 'nameHi' | 'unit'>[];
}

export type ExtractionSummary = Omit<Extraction, 'competitionId' | 'rows' | 'events'>;

export interface FileUpload {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

export interface RowReview {
  status: ExtractedRow['status'];
  athleteId?: string | null;
  eventId?: string | null;
  performance?: number | null;
  rank?: number | null;
  medal?: Medal | null;
}

export interface CalendarQuery {
  from?: string;
  to?: string;
  sportId?: string;
  level?: CompetitionLevel;
  status?: CompetitionStatus;
}

export function competitionApi(c: ApiClient) {
  return {
    list: (q: CalendarQuery = {}) => c.get<Competition[]>('/competitions', { ...q }),
    get: (id: string) => c.get<CompetitionDetail>(`/competitions/${id}`),
    create: (body: CompetitionInput) =>
      c.post<{ id: string; status: CompetitionStatus; version: number }>('/competitions', body),
    decide: (id: string, decision: 'approved' | 'rejected', note?: string) =>
      c.post<{ id: string; status: CompetitionStatus }>(`/competitions/${id}/decision`, { decision, note }),
    events: (sportId?: string) => c.get<SportEvent[]>('/sport-events', sportId ? { sportId } : {}),
    results: {
      list: (competitionId: string) => c.get<CompetitionResult[]>(`/competitions/${competitionId}/results`),
      create: (body: CompetitionResultPayload) =>
        c.post<{
          id: string;
          version: number;
          verification: VerificationState;
          normalised: Normalised | null;
        }>(`/competitions/${body.competitionId}/results`, body),
      batch: (competitionId: string, results: CompetitionResultPayload[]) =>
        c.post<{ created: number; ids: string[] }>(`/competitions/${competitionId}/results/batch`, {
          results,
        }),
      queue: () => c.get<CompetitionResult[]>('/competition-results/queue'),
      verify: (id: string, decision: 'verified' | 'rejected', note?: string) =>
        c.post<VerifyOutcome>(`/competition-results/${id}/verification`, { decision, note }),
      verifyMany: (ids: string[], decision: 'verified' | 'rejected', note?: string) =>
        c.post<VerifyOutcome>('/competition-results/verification', { ids, decision, note }),
      attachEvidence: (id: string, file: FileUpload) =>
        c.post<{ fileId: string }>(`/competition-results/${id}/evidence`, file),
      evidence: (id: string) => c.download(`/competition-results/${id}/evidence`),
    },
    record: (athleteId: string) => c.get<CompetitionRecord>(`/athletes/${athleteId}/competition-record`),
    bouts: { create: (body: BoutInput) => c.post<{ id: string; outcome: string }>('/bouts', body) },
    recomputeRatings: () => c.post<{ sports: number; snapshots: number }>('/ratings/recompute'),
    extractions: {
      upload: (
        competitionId: string,
        file: FileUpload & { eventId?: string | null; ageCategory?: string | null },
      ) => c.post<Extraction>(`/competitions/${competitionId}/extractions`, file),
      list: (competitionId: string) =>
        c.get<ExtractionSummary[]>(`/competitions/${competitionId}/extractions`),
      get: (id: string) => c.get<Extraction>(`/extractions/${id}`),
      review: (id: string, rowNo: number, body: RowReview) =>
        c.patch<Extraction>(`/extractions/${id}/rows/${rowNo}`, body),
      complete: (id: string) => c.post<{ created: number; ids: string[] }>(`/extractions/${id}/complete`),
    },
  };
}

export type CompetitionApi = ReturnType<typeof competitionApi>;
