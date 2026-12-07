import type { CaseState, ProgressStatus } from '@khel/core';
import type { AthleteAnalytics } from './analytics';
import type { ApiClient } from './index';
import type { AthleteTrainingSummary } from './training';

/* ---------------------------------- goals ---------------------------------- */

export type GoalKind = 'test' | 'metric' | 'benchmark' | 'custom';
export type GoalStatus = 'proposed' | 'active' | 'achieved' | 'missed' | 'cancelled';

export interface GoalProgressView {
  current: number | null;
  percent: number | null;
  expectedPercent: number;
  achieved: boolean;
  onSchedule: boolean | null;
}

export interface GoalMilestone {
  id: string;
  titleEn: string;
  titleHi: string | null;
  targetValue: number | null;
  dueOn: string;
  reached: boolean;
}

export interface Goal {
  id: string;
  athleteId: string;
  kind: GoalKind;
  titleEn: string;
  titleHi: string | null;
  testCode: string | null;
  metricCode: string | null;
  baselineValue: number | null;
  targetValue: number | null;
  unit: string | null;
  direction: 'higher' | 'lower' | null;
  startOn: string;
  targetDate: string;
  status: GoalStatus;
  achievedOn: string | null;
  proposedByAthlete: boolean;
  notes: string | null;
  version: number;
  progress: GoalProgressView;
  milestones: GoalMilestone[];
}

export interface RoadmapItem {
  goalId: string;
  goalTitleEn: string;
  goalTitleHi: string | null;
  milestoneId: string;
  titleEn: string;
  titleHi: string | null;
  targetValue: number | null;
  unit: string | null;
  dueOn: string;
  reached: boolean;
  overdue: boolean;
}

export interface GoalInput {
  kind: 'test' | 'metric' | 'custom';
  titleEn: string;
  titleHi?: string | null;
  testCode?: string | null;
  metricCode?: string | null;
  targetValue?: number | null;
  startOn?: string;
  targetDate: string;
  notes?: string | null;
  milestones?: { titleEn: string; titleHi?: string | null; targetValue: number | null; dueOn: string }[];
}

export interface GoalPatch {
  version: number;
  status?: 'active' | 'achieved' | 'missed' | 'cancelled';
  titleEn?: string;
  titleHi?: string | null;
  targetValue?: number | null;
  targetDate?: string;
  notes?: string | null;
}

export interface GoalPreview {
  baselineValue: number | null;
  unit: string | null;
  direction: 'higher' | 'lower' | null;
  ladder: { level: string; order: number; value: number }[];
  milestones: {
    level: string;
    titleEn: string;
    titleHi: string | null;
    targetValue: number | null;
    dueOn: string;
  }[];
}

/* -------------------------------- dashboard -------------------------------- */

export interface AthleteDashboard {
  header: {
    id: string;
    humanId: string;
    nameEn: string;
    nameHi: string | null;
    sex: string;
    dateOfBirth: string;
    age: number;
    photoUrl: string | null;
    paraClassification: string | null;
    consentStatus: string;
    sportName: string | null;
    sportNameHi: string | null;
    institutionId: string | null;
    institutionName: string | null;
    institutionNameHi: string | null;
    coach: { id: string; humanId: string; nameEn: string; nameHi: string | null } | null;
    squad: { id: string; name: string } | null;
    qrPayload: string;
    maskedFields?: string[];
  };
  status: { status: ProgressStatus; reason: string | null; cycleEnd: string } | null;
  analytics: AthleteAnalytics | null;
  trajectory: {
    points: { cycleEnd: string; c: number | null; status: ProgressStatus }[];
    expected: { watchBelow: number; stalledBelow: number };
  } | null;
  training: AthleteTrainingSummary | null;
  goals: { active: number; proposed: number; next: RoadmapItem | null } | null;
  competitions: {
    id: string;
    competitionId: string;
    competitionName: string;
    competitionNameHi: string | null;
    level: string;
    startOn: string;
    eventName: string;
    eventNameHi: string;
    performance: number | null;
    unit: string | null;
    rank: number | null;
    medal: 'gold' | 'silver' | 'bronze' | null;
    verification: string;
  }[];
  cases: {
    open: number;
    items: { id: string; type: string; severity: string; state: CaseState; deadlineAt: string }[];
  } | null;
  gamification: { recentAwards: { badgeCode: string; awardedAt: string }[]; personalRecords: number } | null;
}

export interface TrainingHistoryItem {
  sessionId: string;
  sessionDate: string;
  squadId: string;
  squadName: string;
  typeTags: string[];
  actualMinutes: number;
  squadRpe: number;
  status: string;
  reason: string | null;
  rpe: number | null;
  load: number;
}

export interface AssessmentSeries {
  testCode: string;
  nameEn: string;
  nameHi: string;
  unit: string;
  direction: 'higher' | 'lower';
  decimals: number;
  isGrowth: boolean;
  points: {
    resultId: string;
    measuredOn: string;
    value: number | null;
    method: string;
    eventId: string | null;
    eventName: string | null;
    percentile: number | null;
    provisional: boolean | null;
  }[];
}

/* ---------------------------------- client ---------------------------------- */

export function insightsApi(c: ApiClient) {
  return {
    dashboard: (athleteId: string) => c.get<AthleteDashboard>(`/athletes/${athleteId}/dashboard`),
    trainingHistory: (athleteId: string, q: { from?: string; to?: string; limit?: number } = {}) =>
      c.get<TrainingHistoryItem[]>(`/athletes/${athleteId}/history/training`, q),
    assessmentHistory: (athleteId: string, q: { from?: string; to?: string; testCode?: string } = {}) =>
      c.get<AssessmentSeries[]>(`/athletes/${athleteId}/history/assessments`, q),
    goals: {
      list: (athleteId: string) =>
        c.get<{ goals: Goal[]; timeline: RoadmapItem[] }>(`/athletes/${athleteId}/goals`),
      preview: (athleteId: string, body: GoalInput) =>
        c.post<GoalPreview>(`/athletes/${athleteId}/goals/preview`, body),
      create: (athleteId: string, body: GoalInput) => c.post<Goal>(`/athletes/${athleteId}/goals`, body),
      update: (goalId: string, body: GoalPatch) => c.patch<Goal>(`/goals/${goalId}`, body),
    },
  };
}

export type InsightsApi = ReturnType<typeof insightsApi>;
