import type {
  CoachNoteInput,
  CoachRequestInput,
  CoachRequestType,
  DevelopmentPlanInput,
  FeedbackResponseInput,
  PlanActionStatus,
  PlanActionType,
  PlanStatus,
  RequestDecision,
  SurveyOpenInput,
} from '@khel/core';
import type { ApiClient } from './index';
import type { CoachDetail } from './registry';

export type CoachCategory = 'above' | 'as_expected' | 'below' | 'insufficient';
export type InsufficientReason = 'few_athletes' | 'short_exposure';
export type CoachRequestStatus = 'submitted' | 'approved' | 'rejected';

export interface CoachProfileView {
  coach: CoachDetail;
  windows: { activityDays: number; coverageDays: number };
  squads: {
    id: string;
    name: string;
    sportId: string;
    sportName: string;
    sportNameHi: string;
    institutionName: string;
    role: 'head' | 'assistant';
    validFrom: string;
    athletes: number;
  }[];
  athletes: number;
  logging: { expected: number; logged: number; rate: number | null };
  attendance: { marks: number; rate: number | null };
  testCoverage: { tested: number; athletes: number; rate: number | null };
  statusMix: Record<string, number>;
  metrics: {
    code: string;
    nameEn: string;
    nameHi: string;
    latestMean: number;
    meanChange: number | null;
    n: number;
  }[];
}

export interface ReviewFigures {
  estimate: number | null;
  lower: number | null;
  upper: number | null;
  probabilityAbove: number | null;
  category: CoachCategory;
  influenceFlipped: boolean;
}

export interface ReviewPeriod {
  periodEnd: string;
  sportId: string | null;
  sportName: string | null;
  sportNameHi: string | null;
  shown: boolean;
  insufficientReasons: InsufficientReason[];
  nAthletes: number;
  exposureMonths: number;
  retention: number | null;
  attendance: number | null;
  context: {
    athletes: number;
    baselineMean: number | null;
    shareBelowAverage: number | null;
    ageMean: number | null;
    ageMin: number | null;
    ageMax: number | null;
    facilityIndex: number | null;
    groupSize: number | null;
    windowStart: string;
  };
  descriptive: ReviewFigures | null;
  index: ReviewFigures | null;
  modelVersion: string;
  sharedAt: string | null;
  shared: boolean;
}

export interface CoachReview {
  coachId: string;
  own: boolean;
  periods: ReviewPeriod[];
  notes: { id: string; periodEnd: string | null; text: string; createdAt: string }[];
}

export interface FunnelBands {
  n: number;
  bands: { level: number; lower: number; upper: number }[];
}

export interface FunnelPoint {
  coachId: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  sportId: string | null;
  sportName: string | null;
  sportNameHi: string | null;
  n: number;
  y: number;
  estimate: number | null;
  lower: number | null;
  upper: number | null;
  category: CoachCategory;
}

export interface Funnel {
  periodEnd: string | null;
  points: FunnelPoint[];
  limits: FunnelBands[];
  counts: Record<CoachCategory, number>;
}

export interface SelfPosition {
  periodEnd: string | null;
  own: {
    sportId: string | null;
    sportName: string | null;
    sportNameHi: string | null;
    n: number;
    y: number | null;
    estimate: number | null;
    lower: number | null;
    upper: number | null;
    category: CoachCategory;
  }[];
  others: { n: number; y: number }[];
  limits: FunnelBands[];
}

export interface CoachHistory {
  index: {
    periodEnd: string;
    sportId: string | null;
    sportName: string | null;
    sportNameHi: string | null;
    estimate: number | null;
    lower: number | null;
    upper: number | null;
    category: CoachCategory;
  }[];
  metrics: { code: string; nameEn: string; nameHi: string; asOf: string; mean: number; n: number }[];
}

export interface PlanAction {
  id: string;
  type: PlanActionType;
  description: string;
  ownerUserId: string | null;
  ownerName: string | null;
  dueOn: string;
  status: PlanActionStatus;
  completedOn: string | null;
  overdue: boolean;
}

export interface DevelopmentPlan {
  id: string;
  reviewPeriodEnd: string;
  agreedOn: string | null;
  status: PlanStatus;
  actions: PlanAction[];
}

export interface OverdueAction {
  id: string;
  planId: string;
  coachId: string;
  coachHumanId: string;
  coachNameEn: string;
  coachNameHi: string | null;
  type: PlanActionType;
  description: string;
  ownerName: string | null;
  dueOn: string;
}

export interface CoachRequest {
  id: string;
  coachId: string;
  coachHumanId: string;
  coachNameEn: string;
  coachNameHi: string | null;
  decidedByName: string | null;
  type: CoachRequestType;
  justification: string;
  status: CoachRequestStatus;
  decisionReason: string | null;
  decidedAt: string | null;
  createdAt: string;
  dueAt: string;
  overdue: boolean;
}

export interface SurveyItem {
  code: string;
  textEn: string;
  textHi: string;
}

export interface SurveyResults {
  minResponses: number;
  items: SurveyItem[];
  surveys: {
    id: string;
    term: string;
    opensOn: string;
    closesOn: string;
    n: number;
    hidden: boolean;
    items: { code: string; mean: number; distribution: number[] }[];
  }[];
}

export interface MySurveys {
  items: SurveyItem[];
  surveys: {
    id: string;
    term: string;
    closesOn: string;
    coachId: string;
    coachNameEn: string;
    coachNameHi: string | null;
  }[];
}

export interface CoachingRun {
  periodEnd: string;
  windowStart: string;
  units: number;
  categories: Record<CoachCategory, number>;
}

/** Coach development (P15): profile, review, funnel, notes, plans, requests and the athlete survey. */
export function coachingApi(c: ApiClient) {
  return {
    me: () => c.get<{ coachId: string }>('/coaching/me'),
    run: (periodEnd?: string) => c.post<CoachingRun[]>('/coaching/run', undefined, { query: { periodEnd } }),
    profile: (coachId: string) => c.get<CoachProfileView>(`/coaching/coaches/${coachId}/profile`),
    review: (coachId: string) => c.get<CoachReview>(`/coaching/coaches/${coachId}/review`),
    share: (coachId: string, periodEnd: string) =>
      c.post<{ shared: number }>(`/coaching/coaches/${coachId}/reviews/${periodEnd}/share`),
    position: (coachId: string) => c.get<SelfPosition>(`/coaching/coaches/${coachId}/position`),
    history: (coachId: string) => c.get<CoachHistory>(`/coaching/coaches/${coachId}/history`),
    funnel: (q: { periodEnd?: string; sportId?: string } = {}) => c.get<Funnel>('/coaching/funnel', { ...q }),
    addNote: (coachId: string, body: CoachNoteInput) =>
      c.post<{ id: string }>(`/coaching/coaches/${coachId}/notes`, body),
    plans: {
      list: (coachId: string) => c.get<DevelopmentPlan[]>(`/coaching/coaches/${coachId}/plans`),
      create: (coachId: string, body: DevelopmentPlanInput) =>
        c.post<{ id: string; actions: number }>(`/coaching/coaches/${coachId}/plans`, body),
      updateAction: (actionId: string, status: 'done' | 'cancelled') =>
        c.patch<{ id: string; status: PlanActionStatus; planCompleted: boolean }>(
          `/coaching/plan-actions/${actionId}`,
          { status },
        ),
      overdue: () => c.get<OverdueAction[]>('/coaching/plan-actions/overdue'),
    },
    requests: {
      list: (q: { status?: CoachRequestStatus } = {}) =>
        c.get<CoachRequest[]>('/coaching/requests', { ...q }),
      create: (coachId: string, body: CoachRequestInput) =>
        c.post<{ id: string; status: CoachRequestStatus }>(`/coaching/coaches/${coachId}/requests`, body),
      decide: (id: string, body: RequestDecision) =>
        c.post<{ id: string; status: CoachRequestStatus }>(`/coaching/requests/${id}/decision`, body),
    },
    surveys: {
      open: (body: SurveyOpenInput) => c.post<{ opened: number; skipped: number }>('/coaching/surveys', body),
      results: (coachId: string) => c.get<SurveyResults>(`/coaching/coaches/${coachId}/feedback`),
      mine: () => c.get<MySurveys>('/coaching/surveys/mine'),
      respond: (surveyId: string, body: FeedbackResponseInput) =>
        c.post<{ surveyId: string; recorded: boolean }>(`/coaching/surveys/${surveyId}/responses`, body),
    },
  };
}
export type CoachingApi = ReturnType<typeof coachingApi>;
