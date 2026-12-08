import type {
  ReviewSetup,
  ReviewRun,
  ReviewAnalysis,
  ReviewResponseInput,
  SelectionRubric,
  NominationInput,
  PanelMemberInput,
  ProspectInput,
  ReviewActionInput,
  SelectionDecision,
  SelectionDecisionInput,
  SelectionInput,
  TrialInput,
  WatchlistAction,
} from '@khel/core';
import type { ApiClient } from './index';

export type TalentFlag = 'high_signal' | 'fast_learner' | 'late_developer';
export type TalentComponents = Record<'performance' | 'progress' | 'competition', number | null>;

export interface WatchlistQuery {
  sportId?: string;
  sex?: 'F' | 'M' | 'X';
  ageMin?: number;
  ageMax?: number;
  districtId?: string;
  institutionId?: string;
  minSignal?: number;
  flag?: string;
}

/** An athlete on the watchlist (dates are ISO strings on the wire). */
export interface WatchlistEntry {
  athleteId: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  sex: string;
  age: number;
  sportName: string | null;
  sportNameHi: string | null;
  institutionName: string | null;
  institutionNameHi: string | null;
  districtId: string | null;
  districtName: string | null;
  signal: number | null;
  lower: number | null;
  upper: number | null;
  components: TalentComponents;
  flags: string[];
  relativeAgeQuarter: number | null;
  maturityCategory: string | null;
  trainingAgeYears: number | null;
  computedOn: string | null;
  nominations: number;
  lastAction: WatchlistAction | null;
  lastActionAt: string | null;
  verified: number;
  unverified: number;
}

export type MakeupDimension = 'sex' | 'district' | 'relativeAgeQuarter' | 'maturity';
export interface MakeupRow {
  key: string;
  pool: number;
  poolShare: number;
  shortlist: number;
  shortlistShare: number;
  gap: number;
}
export interface Makeup {
  basis?: 'decisions' | 'top_signal';
  pool: number;
  shortlist: number;
  makeup: Record<MakeupDimension, MakeupRow[]>;
}

export interface TalentEvidence {
  athlete: {
    id: string;
    humanId: string;
    nameEn: string;
    nameHi: string | null;
    sex: string;
    dob: string;
    age: number;
    sportName: string | null;
    sportNameHi: string | null;
    institutionName: string | null;
    districtName: string | null;
  };
  latest: {
    computedOn: string;
    signal: number;
    lower: number;
    upper: number;
    flags: string[];
    components: TalentComponents;
    relativeAgeQuarter: number | null;
    maturityCategory: string | null;
    trainingAgeYears: number | null;
    version: string;
  } | null;
  history: { computedOn: string; signal: number; lower: number; upper: number; flags: string[] }[];
  weights: Record<string, unknown>;
  progressCycles: number[];
  tests: {
    testCode: string;
    nameEn: string;
    nameHi: string;
    measuredOn: string;
    value: number;
    unit: string;
    percentile: number | null;
    exceptional: boolean;
    verification: string;
    counted: boolean;
  }[];
  competitions: {
    id: string;
    competitionName: string;
    startOn: string;
    eventName: string;
    rank: number | null;
    percentile: number | null;
    verification: string;
    weight: number;
  }[];
  nominations: {
    id: string;
    reason: string;
    status: string;
    byName: string | null;
    createdAt: string;
    dueAt: string;
  }[];
  actions: {
    id: string;
    action: WatchlistAction;
    reason: string;
    byName: string | null;
    createdAt: string;
  }[];
}

export type NominationStatus = 'pending' | 'acknowledged' | 'escalated';
export interface Nomination {
  id: string;
  athleteId: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  institutionName: string | null;
  reason: string;
  status: NominationStatus;
  byName: string | null;
  createdAt: string;
  dueAt: string;
  acknowledgedAt: string | null;
  overdue: boolean;
}

export type SelectionStatus = 'draft' | 'pool_built' | 'reviewing' | 'decided' | 'closed';
export interface SelectionSummary {
  id: string;
  name: string;
  nameHi: string | null;
  sportName: string;
  sportNameHi: string;
  ageMin: number;
  ageMax: number;
  sex: string | null;
  intake: number;
  status: SelectionStatus;
  closesOn: string | null;
  candidates: number;
  decided: number;
  panelExpiresAt: string | null;
}

export interface CandidateSnapshot {
  age: number;
  sex: string;
  districtId: string | null;
  districtName: string | null;
  signal: number | null;
  lower: number | null;
  upper: number | null;
  components: TalentComponents;
  flags: string[];
  relativeAgeQuarter: number;
  maturityCategory: string | null;
  trainingAgeYears: number | null;
  tests: Record<string, number>;
  bestCompetitionPercentile: number | null;
  nominated: boolean;
}

export interface Candidate {
  id: string;
  maskedCode: string;
  /** Null unless a manager unmasked the selection. */
  athleteId: string | null;
  name: string | null;
  nameHi: string | null;
  humanId: string | null;
  source: 'criteria' | 'nomination' | 'trial' | 'manual';
  snapshot: CandidateSnapshot;
  trialScores: Record<string, number>;
  decision: SelectionDecision | null;
  decisionReason: string | null;
  decidedAt: string | null;
  notifiedAt: string | null;
}

export interface SelectionDetail extends Omit<SelectionSummary, 'candidates' | 'decided'> {
  sportId: string;
  criteria: Record<string, unknown>;
  canManage: boolean;
  masked: boolean;
  /** How many candidates may be compared at once (configured). */
  compareLimits: { min: number; max: number };
  panel: { id: string; userId: string; name: string; expiresAt: string; active: boolean }[];
  candidates: Candidate[];
}

export type ComparedCandidate = Pick<
  Candidate,
  'id' | 'maskedCode' | 'snapshot' | 'trialScores' | 'decision'
>;

export type TrialStatus = 'planned' | 'open' | 'completed' | 'published';
export interface TrialSummary {
  id: string;
  name: string;
  nameHi: string | null;
  sportName: string;
  heldOn: string;
  venue: string | null;
  status: TrialStatus;
  districtName: string | null;
  prospects: number;
}
export interface TrialProspect {
  id: string;
  name: string;
  nameHi: string | null;
  dateOfBirth: string;
  sex: string;
  consentMethod: string;
  talentPoolOptIn: boolean;
  results: Record<string, number>;
  score: number | null;
  meritRank: number | null;
  purgeAfter: string;
}
export interface TrialDetail {
  id: string;
  name: string;
  nameHi: string | null;
  sportId: string;
  districtId: string | null;
  venue: string | null;
  heldOn: string;
  batteryCode: string | null;
  status: TrialStatus;
  tests: { testCode: string; direction: 'higher' | 'lower'; nameEn: string; nameHi: string; unit: string }[];
  prospects: TrialProspect[];
}

/** Talent watchlist, nominations, selections and trials (TAL). */
export function talentApi(c: ApiClient) {
  return {
    watchlist: (q: WatchlistQuery = {}) => c.get<WatchlistEntry[]>('/talent/watchlist', { ...q }),
    watchlistMakeup: (q: WatchlistQuery = {}) => c.get<Makeup>('/talent/watchlist/makeup', { ...q }),
    evidence: (athleteId: string) => c.get<TalentEvidence>(`/talent/athletes/${athleteId}`),
    review: (athleteId: string, body: ReviewActionInput) =>
      c.post<{ id: string; action: WatchlistAction; createdAt: string; acknowledged: number }>(
        `/talent/athletes/${athleteId}/actions`,
        body,
      ),
    run: () =>
      c.post<{ computedOn: string; athletes: number; signals: number; watchlist: number; version: string }>(
        '/talent/run',
      ),
    nominations: {
      list: (q: { status?: 'open' | NominationStatus } = {}) =>
        c.get<Nomination[]>('/talent/nominations', { ...q }),
      create: (body: NominationInput) =>
        c.post<{ id: string; status: NominationStatus; dueAt: string }>('/talent/nominations', body),
      acknowledge: (id: string) =>
        c.post<{ id: string; status: NominationStatus }>(`/talent/nominations/${id}/acknowledge`),
    },
  };
}
export type TalentApi = ReturnType<typeof talentApi>;

export function selectionsApi(c: ApiClient) {
  return {
    reviewSetup: (id: string) => c.get<ReviewSetup>(`/selections/${id}/stress-test`),
    approveRubric: (
      id: string,
      body: { rubric: SelectionRubric; reason: string; expectedRevision: number },
    ) => c.post<{ id: string }>(`/selections/${id}/rubrics`, body),
    runReview: (id: string, body: { lang: 'en' | 'hi'; requestId: string }) =>
      c.post<{ id: string }>(`/selections/${id}/stress-tests`, body),
    reviewRun: (id: string, runId: string) => c.get<ReviewRun>(`/selections/${id}/stress-tests/${runId}`),
    reviewScenario: (id: string, runId: string, weights: Record<string, number>) =>
      c.post<ReviewAnalysis>(`/selections/${id}/stress-tests/${runId}/scenarios`, { weights }),
    respondReview: (id: string, runId: string, body: ReviewResponseInput) =>
      c.post<{ id: string }>(`/selections/${id}/stress-tests/${runId}/responses`, body),
    closeReview: (id: string, runId: string, body: { reason: string }) =>
      c.post<{ id: string }>(`/selections/${id}/stress-tests/${runId}/review`, body),
    reviewExport: (id: string, runId: string) =>
      c.download(`/selections/${id}/stress-tests/${runId}/export.json`),
    list: () => c.get<SelectionSummary[]>('/selections'),
    create: (body: SelectionInput) => c.post<{ id: string; status: SelectionStatus }>('/selections', body),
    get: (id: string, unmask = false) =>
      c.get<SelectionDetail>(`/selections/${id}`, unmask ? { unmask: true } : undefined),
    buildPool: (id: string) => c.post<{ candidates: number }>(`/selections/${id}/pool`),
    compare: (id: string, candidateIds: string[]) =>
      c.get<ComparedCandidate[]>(`/selections/${id}/compare`, { ids: candidateIds.join(',') }),
    makeup: (id: string) => c.get<Makeup>(`/selections/${id}/makeup`),
    addPanelMember: (id: string, body: PanelMemberInput) =>
      c.post<{ id: string; expiresAt: string }>(`/selections/${id}/panel`, body),
    eligiblePanel: (id: string) =>
      c.get<
        {
          userId: string;
          name: string;
          title: string;
          onPanel: boolean;
          conflict: 'staff' | 'coach' | null;
        }[]
      >(`/selections/${id}/panel/eligible`),
    removePanelMember: (id: string, memberId: string) =>
      c.delete<void>(`/selections/${id}/panel/${memberId}`),
    setTrialScores: (id: string, candidateId: string, scores: Record<string, number>) =>
      c.put<{ id: string; trialScores: Record<string, number> }>(
        `/selections/${id}/candidates/${candidateId}/trial-scores`,
        { scores },
      ),
    decide: (id: string, candidateId: string, body: SelectionDecisionInput) =>
      c.post<{ id: string; decision: SelectionDecision; maskedCode: string }>(
        `/selections/${id}/candidates/${candidateId}/decision`,
        body,
      ),
    finalize: (id: string) => c.post<{ status: 'decided'; notified: number }>(`/selections/${id}/finalize`),
    /** The candidate's bilingual evidence pack as PDF bytes. */
    evidencePdf: (id: string, candidateId: string, unmask = false) =>
      c.download(
        `/selections/${id}/candidates/${candidateId}/evidence.pdf`,
        unmask ? { unmask: true } : undefined,
      ),
  };
}
export type SelectionsApi = ReturnType<typeof selectionsApi>;

export function trialsApi(c: ApiClient) {
  return {
    list: () => c.get<TrialSummary[]>('/trials'),
    create: (body: TrialInput) => c.post<{ id: string; status: TrialStatus }>('/trials', body),
    get: (id: string) => c.get<TrialDetail>(`/trials/${id}`),
    addProspect: (id: string, body: ProspectInput) =>
      c.post<{ id: string; purgeAfter: string }>(`/trials/${id}/prospects`, body),
    recordResults: (id: string, prospectId: string, results: Record<string, number>) =>
      c.put<{
        id: string;
        score: number | null;
        results: Record<string, number>;
        percentiles: Record<string, number>;
      }>(`/trials/${id}/prospects/${prospectId}/results`, { results }),
    publish: (id: string) => c.post<{ status: 'published'; ranked: number }>(`/trials/${id}/publish`),
  };
}
export type TrialsApi = ReturnType<typeof trialsApi>;
