import type { ApiClient } from './index';
import type { ChallengeBoard, CueId, LiveRepInput } from '@khel/core';

/* ------------------------------- narratives ------------------------------- */

export type NarrativeKind = 'athlete_summary' | 'institution_report' | 'district_report';
export type ReportNarrativeKind = Exclude<NarrativeKind, 'athlete_summary'>;

export interface Narrative {
  id: string;
  kind: NarrativeKind;
  subjectType: string;
  subjectId: string;
  lang: 'en' | 'hi';
  period: string | null;
  /** What readers see: the reviewer's edit if any, else the draft. */
  text: string;
  /** The original draft; null for athletes and guardians. */
  draftText: string | null;
  edited: boolean;
  generator: 'llm' | 'template';
  model: string | null;
  grounded: boolean;
  /** Why the template was used instead of the AI draft. */
  fallback: string | null;
  unsupported: string[];
  status: 'draft' | 'approved' | 'rejected';
  /** The configured word limit for this kind of narrative. */
  maxWords: number;
  approvedBy: { name: string; nameHi: string | null } | null;
  approvedAt: string | null;
  createdAt: string;
}

export function narrativesApi(c: ApiClient) {
  return {
    forAthlete: (athleteId: string) => c.get<Narrative[]>(`/athletes/${athleteId}/narratives`),
    draftAthlete: (athleteId: string, body: { lang?: 'en' | 'hi'; period?: string } = {}) =>
      c.post<Narrative>(`/athletes/${athleteId}/narratives`, body),
    forReport: (q: { kind: ReportNarrativeKind; subjectId: string; period?: string }) =>
      c.get<Narrative[]>('/narratives', { ...q }),
    draftReport: (body: {
      kind: ReportNarrativeKind;
      subjectId: string;
      lang?: 'en' | 'hi';
      period?: string;
    }) => c.post<Narrative>('/narratives', body),
    edit: (id: string, text: string) => c.patch<Narrative>(`/narratives/${id}`, { text }),
    decide: (id: string, body: { decision: 'approve' | 'reject'; text?: string }) =>
      c.post<Narrative>(`/narratives/${id}/decision`, body),
  };
}
export type NarrativesApi = ReturnType<typeof narrativesApi>;

/* --------------------------------- video --------------------------------- */

export type VideoKind = 'jump' | 'reps' | 'sprint';

export interface VideoSetup {
  consentPurpose?: string | null;
  analysis: Record<
    string,
    {
      kind: VideoKind;
      joint?: 'elbow' | 'hip' | 'knee';
      low?: number;
      high?: number;
      minRepMs?: number;
      lines?: number[];
    }
  >;
  minFps: Record<string, number>;
  poseModel: { modelUrl: string; wasmUrl: string; version: string };
  retention: { deviceDays: number; serverDays: number };
  maxUploadMb: number;
}

export interface VideoRecord {
  id: string;
  athleteId: string;
  testCode: string;
  frameRate: number;
  durationMs: number | null;
  uploadReason: string | null;
  hasFile: boolean;
  resultId: string | null;
  retentionUntil: string;
  createdAt: string;
}

export interface VideoAnalysis {
  id: string;
  videoId: string;
  kind: VideoKind;
  modelVersion: string;
  frameRate: number;
  value: number;
  outputs: Record<string, unknown>;
  confidence: number;
  confirmed: boolean;
  resultId: string | null;
  confirmedAt: string | null;
  createdAt: string;
}

export interface VideoAnnotation {
  id: string;
  frame: number;
  kind: 'line' | 'angle' | 'text';
  data: Record<string, unknown>;
  createdAt: string;
}

export interface PushUpAdvice {
  /** Older API deployments return the short review until upgraded. */
  formSteps?: string[];
  progression?: string;
  observation: string;
  nextSet: string;
  exercise: string | null;
}

export type VideoDetail = VideoRecord & { analyses: VideoAnalysis[]; annotations: VideoAnnotation[] };

export interface VideoCaptureInput {
  testCode: string;
  frameRate: number;
  durationMs?: number;
  uploadReason?: 'verification' | 'sample' | 'review';
  upload?: { fileName: string; mimeType: 'video/mp4' | 'video/webm' | 'video/quicktime'; dataBase64: string };
}

export function videoApi(c: ApiClient) {
  const challenges = (id: string) => `/athletes/${id}/push-up-challenges`;
  return {
    challenges: (id: string, portal = false) =>
      c.get<ChallengeBoard>((portal ? '/portal' : '') + challenges(id)),
    propose: (id: string, baselineId: string) => c.post<{ id: string }>(challenges(id), { baselineId }),
    decideChallenge: (id: string, experiment: string, cue: CueId | null) =>
      c.post<{ id: string }>(challenges(id) + '/' + experiment + '/decision', { cue }),
    evaluateChallenge: (id: string, experiment: string, analysisId: string, tried: boolean) =>
      c.post<{ id: string }>(challenges(id) + '/' + experiment + '/follow-up', { analysisId, tried }),
    replayFile: (id: string, experiment: string, videoId: string, portal = false) =>
      c.download((portal ? '/portal' : '') + challenges(id) + '/' + experiment + '/file/' + videoId),
    publishLive: (athleteId: string, body: LiveRepInput) =>
      c.post<{ resultId: string; value: number }>(`/athletes/${athleteId}/live-rep-sets`, body),
    setup: () => c.get<VideoSetup>('/video/setup'),
    list: (athleteId: string) => c.get<VideoRecord[]>(`/athletes/${athleteId}/videos`),
    capture: (athleteId: string, body: VideoCaptureInput) =>
      c.post<VideoRecord>(`/athletes/${athleteId}/videos`, body),
    get: (id: string) => c.get<VideoDetail>(`/videos/${id}`),
    file: (id: string) => c.download(`/videos/${id}/file`),
    remove: (id: string) => c.delete<{ id: string; deleted: boolean }>(`/videos/${id}`),
    analyse: (
      id: string,
      body: {
        signal: (number | null)[];
        hipOffsets?: (number | null)[];
        modelVersion: string;
        lines?: number[];
      },
    ) => c.post<VideoAnalysis>(`/videos/${id}/analyses`, body),
    coaching: (id: string, analysisId: string, lang: 'en' | 'hi') =>
      c.post<PushUpAdvice>(`/videos/${id}/analyses/${analysisId}/coaching`, { lang }),
    confirm: (
      id: string,
      analysisId: string,
      body: { measuredOn?: string; confirmedOutlier?: boolean } = {},
    ) =>
      c.post<{ analysis: VideoAnalysis; resultId: string; value: number | null }>(
        `/videos/${id}/analyses/${analysisId}/confirm`,
        body,
      ),
    annotate: (
      id: string,
      body: { frame: number; kind: 'line' | 'angle' | 'text'; data: Record<string, unknown> },
    ) => c.post<VideoAnnotation>(`/videos/${id}/annotations`, body),
  };
}
export type VideoApi = ReturnType<typeof videoApi>;
