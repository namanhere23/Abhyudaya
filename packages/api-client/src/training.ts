import type {
  AttendanceStatus,
  InjuryInput,
  InjuryUpdate,
  SessionSave,
  VoiceDraft,
  VoiceReplyField,
  WellnessInput,
} from '@khel/core';
import type { ApiClient } from './index';

/* ---------------------------------- shapes ---------------------------------- */

export type ApprovalStatus = 'not_required' | 'pending' | 'approved' | 'rejected';
export type AbsenceFlag = 'streak' | 'rate' | null;
export type TrainingImpact = 'full' | 'modified' | 'none';

export interface TimetableSlot {
  weekday: number;
  start: string;
  minutes: number;
}

export interface TodayView {
  date: string;
  squads: {
    id: string;
    name: string;
    institutionName: string;
    athleteCount: number;
    scheduled: TimetableSlot[];
    sessions: {
      id: string;
      startTime: string | null;
      actualMinutes: number;
      approvalStatus: ApprovalStatus;
      present: number;
      marked: number;
    }[];
  }[];
  tasks: { pendingApprovals: number; openInjuries: number; wellnessFlags: number };
}

export interface SessionRow {
  id: string;
  squadId: string;
  squadName: string;
  institutionName: string;
  sessionDate: string;
  startTime: string | null;
  actualMinutes: number;
  squadRpe: number;
  load: number;
  typeTags: string[];
  source: string;
  approvalStatus: ApprovalStatus;
  present: number;
  marked: number;
  version: number;
}

export interface RosterEntry {
  id: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  onLeave: boolean;
  /** Development-monitoring consent; without it the athlete cannot be marked. */
  canRecord: boolean;
  mark: { status: AttendanceStatus; reason: string | null; rpe: number | null } | null;
}

export interface SessionDetail {
  id: string;
  squadId: string;
  squadName: string;
  sessionDate: string;
  startTime: string | null;
  plannedMinutes: number | null;
  actualMinutes: number;
  typeTags: string[];
  squadRpe: number;
  load: number;
  notes: string | null;
  source: string;
  approvalStatus: ApprovalStatus;
  version: number;
  roster: RosterEntry[];
  late: boolean;
  canEdit: boolean;
  canApprove: boolean;
}

export interface SquadRoster {
  squadId: string;
  name: string;
  sportId: string;
  institutionName: string;
  timetable: TimetableSlot[];
  lateEntryDays: number;
  canEdit: boolean;
  roster: RosterEntry[];
}

export interface SessionHistoryEntry {
  at: string;
  action: string;
  actorRole: string | null;
  actorName: string | null;
  athleteName: string | null;
  athleteNameHi: string | null;
  details: { before?: Record<string, unknown>; after?: Record<string, unknown>; note?: string } & Record<
    string,
    unknown
  >;
}

export interface SessionTemplate {
  id: string;
  code: string;
  name: string;
  nameHi: string;
  sportId: string | null;
  typeTags: string[];
  defaultMinutes: number;
  defaultRpe: number;
}

export interface AttendanceSummary {
  sessions: number;
  attended: number;
  byStatus: Partial<Record<AttendanceStatus, number>>;
  rate: number | null;
  streak: number;
}

export interface LoadPoint {
  weekStart: string;
  load: number;
  sessions: number;
}

export interface AthleteTrainingSummary {
  athleteId: string;
  last4Weeks: AttendanceSummary;
  season: AttendanceSummary & { from: string };
  flag: AbsenceFlag;
  weeklyLoad: LoadPoint[];
  injuryPeriods: { occurredOn: string; returnedOn: string | null; trainingImpact: TrainingImpact }[];
}

export interface SquadTrainingSummary {
  squadId: string;
  from: string;
  to: string;
  sessions: number;
  minutes: number;
  attendanceRate: number | null;
  flagged: number;
  athletes: (AttendanceSummary & {
    id: string;
    humanId: string;
    nameEn: string;
    nameHi: string | null;
    flag: AbsenceFlag;
  })[];
  weeklyLoad: LoadPoint[];
}

export interface InstitutionTrainingSummary {
  institutionId: string;
  from: string;
  to: string;
  squads: {
    squadId: string;
    name: string;
    sessions: number;
    minutes: number;
    load: number;
    attendanceRate: number | null;
    flagged: number;
  }[];
}

export interface Injury {
  id: string;
  athleteId: string;
  occurredOn: string;
  bodyArea: string;
  type: string;
  trainingImpact: TrainingImpact;
  expectedReturnOn: string | null;
  returnedOn: string | null;
  /** Null with `maskedFields: ['medicalNotes']` for roles without medical access. */
  medicalNotes: string | null;
  version: number;
  maskedFields?: string[];
}
export type InjuryListItem = Injury & {
  athleteName: string;
  athleteNameHi: string | null;
  athleteHumanId: string;
};

export interface WellnessCheckin {
  id: string;
  athleteId: string;
  checkinDate: string;
  sleep: number;
  fatigue: number;
  soreness: number;
  stress: number;
  mood: number;
  redFlag: boolean;
  note: string | null;
  followedUpAt: string | null;
  maskedFields?: string[];
}

export type VoiceDraftResult = VoiceDraft & { parser: string };

export interface VoiceVocabularyDto {
  metaAvailable?: boolean;
  sessionTypes: [string, string, string][];
  absenceReasons: [string, string, string][];
  bodyAreas: [string, string, string][];
  rpeAnchors: [number, string, string][];
}

export interface SessionQuery {
  squadId?: string;
  from?: string;
  to?: string;
  approval?: ApprovalStatus;
  limit?: number;
}

/* ---------------------------------- calls ---------------------------------- */

type Q = Record<string, string | number | boolean | undefined | null>;

export function trainingApi(c: ApiClient) {
  return {
    today: (date?: string) => c.get<TodayView>('/training/today', { date }),
    sessions: {
      list: (q: SessionQuery = {}) => c.get<SessionRow[]>('/training/sessions', q as Q),
      get: (id: string) => c.get<SessionDetail>(`/training/sessions/${id}`),
      /** Creates or edits a session (client-made UUID v7 id) and saves the changed marks with it. */
      save: (id: string, body: SessionSave) =>
        c.put<{ id: string; version: number; approvalStatus: ApprovalStatus; load: number }>(
          `/training/sessions/${id}`,
          body,
        ),
      decide: (id: string, decision: 'approved' | 'rejected', note?: string) =>
        c.post<{ id: string; approvalStatus: ApprovalStatus; version: number }>(
          `/training/sessions/${id}/decision`,
          { decision, note: note || undefined },
        ),
      history: (id: string) => c.get<SessionHistoryEntry[]>(`/training/sessions/${id}/history`),
    },
    squadRoster: (squadId: string) => c.get<SquadRoster>(`/training/squads/${squadId}/roster`),
    templates: (sportId?: string) => c.get<SessionTemplate[]>('/training/templates', { sportId }),
    summary: {
      athlete: (id: string) => c.get<AthleteTrainingSummary>(`/training/summary/athletes/${id}`),
      squad: (id: string, weeks = 4) =>
        c.get<SquadTrainingSummary>(`/training/summary/squads/${id}`, { weeks }),
      institution: (id: string, weeks = 4) =>
        c.get<InstitutionTrainingSummary>(`/training/summary/institutions/${id}`, { weeks }),
    },
    injuries: {
      list: (q: { athleteId?: string; squadId?: string; open?: boolean } = {}) =>
        c.get<InjuryListItem[]>('/injuries', q as Q),
      create: (input: InjuryInput) => c.post<Injury>('/injuries', input),
      update: (id: string, patch: InjuryUpdate) => c.patch<Injury>(`/injuries/${id}`, patch),
    },
    wellness: {
      submit: (input: WellnessInput) => c.post<WellnessCheckin & { flags: string[] }>('/wellness', input),
      list: (athleteId: string, days = 28) =>
        c.get<WellnessCheckin[]>(`/athletes/${athleteId}/wellness`, { days }),
      flags: (squadId?: string) =>
        c.get<(WellnessCheckin & { athleteName: string; athleteNameHi: string | null })[]>(
          '/wellness/flags',
          {
            squadId,
          },
        ),
      followUp: (id: string) => c.post<WellnessCheckin>(`/wellness/${id}/follow-up`),
    },
    voice: {
      transcribe: (squadId: string, audio: string, locale: string, signal?: AbortSignal) =>
        c.post<{ transcript: string; model: string }>(
          '/training/voice/transcribe',
          { squadId, audio, locale },
          { signal },
        ),
      parse: (
        squadId: string,
        transcript: string,
        signal?: AbortSignal,
        useMeta = false,
        replyTo?: VoiceReplyField,
      ) =>
        c.post<VoiceDraftResult>(
          '/training/voice/parse',
          { squadId, transcript, ...(useMeta && { useMeta }), replyTo },
          { signal },
        ),
      vocabulary: () => c.get<VoiceVocabularyDto>('/training/voice/vocabulary'),
    },
  };
}

export type TrainingApi = ReturnType<typeof trainingApi>;
