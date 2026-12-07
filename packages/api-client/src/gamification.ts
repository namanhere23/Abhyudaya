import type { ApiClient } from './index';

export type GamSubject = 'athlete' | 'coach';
export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'platinum';
export type BoardMeasure = 'test' | 'metric' | 'improvement' | 'xp' | 'coach_index';
export type BoardScopeLevel = 'institution' | 'district' | 'state';

export interface GamLevel {
  level: number;
  nameEn: string;
  nameHi: string;
  xp: number;
  minXp: number;
  nextMinXp: number | null;
  nextNameEn: string | null;
  nextNameHi: string | null;
  progress: number;
}

export interface BadgeView {
  code: string;
  category: string;
  tier: BadgeTier;
  icon: string;
  nameEn: string;
  nameHi: string;
  descriptionEn: string;
  descriptionHi: string;
  xp: number;
  repeatable: 'once' | 'per_season' | 'per_cycle';
  milestone: boolean;
  earned: boolean;
  times: number;
  lastAwardedAt: string | null;
  unseen: boolean;
  progress: { current: number; target: number } | null;
}

export interface PersonalRecordView {
  testCode: string;
  nameEn: string;
  nameHi: string;
  unit: string;
  decimals: number;
  direction: 'higher' | 'lower';
  value: number;
  previousValue: number | null;
  setOn: string;
  isCurrent: boolean;
}

export interface GamProfile {
  subjectType: GamSubject;
  subjectId: string;
  xp: { total: number; season: number; seasonStart: string };
  level: GamLevel | null;
  badges: BadgeView[];
  streaks: { kind: string; current: number; best: number; lastEventOn: string | null }[];
  recentXp: { source: string; xp: number; earnedOn: string }[];
  personalRecords: PersonalRecordView[];
}

export interface RecordGap {
  scopeLevel: string;
  value: number;
  holderName: string | null;
  held: boolean;
  setOn: string | null;
  source: string;
  gap: number;
  reached: boolean;
}

export interface GamInsights {
  athleteId: string;
  ageCategory: string;
  sex: string;
  seasonStart: string;
  tests: {
    testCode: string;
    nameEn: string;
    nameHi: string;
    unit: string;
    decimals: number;
    direction: 'higher' | 'lower';
    best: { value: number; on: string };
    records: RecordGap[];
    category: {
      participants: number;
      percentile: number | null;
      best: number;
      gap: number;
      reached: boolean;
    };
  }[];
}

export interface BoardDefinition {
  code: string;
  subjectType: GamSubject;
  nameEn: string;
  nameHi: string;
  descriptionEn: string;
  descriptionHi: string;
  measure: BoardMeasure;
  measureCode: string | null;
  scopeLevels: BoardScopeLevel[];
  period: 'season' | 'quarter' | 'all_time';
  minParticipants: number;
  verifiedOnly: boolean;
}

export interface BoardEntry {
  rank: number;
  tied: boolean;
  subjectId: string | null;
  name: string;
  isSelf: boolean;
  value: number;
  lower?: number | null;
  upper?: number | null;
  context: { relativeAgeQuarter: number | null; maturityCategory: string | null };
}

export interface Board {
  definition: Omit<BoardDefinition, 'subjectType' | 'scopeLevels' | 'period'>;
  scope: { level: string; id: string | null };
  period: { kind: string; from: string; to: string };
  category: { sportId: string; ageCategory: string; sex: string } | null;
  unit: string;
  direction: 'higher' | 'lower';
  decimals: number;
  participants: number;
  hidden: boolean;
  entries: BoardEntry[];
  self: BoardEntry | null;
  distribution: number[] | null;
}

export interface BoardQuery {
  scopeLevel?: BoardScopeLevel;
  scopeId?: string;
  sportId?: string;
  ageCategory?: string;
  sex?: 'F' | 'M' | 'X';
}

export interface GamificationRun {
  asOf: string;
  athletes: number;
  coaches: number;
  personalRecords: { added: number; removed: number };
  records: number;
  awards: number;
  xpRows: number;
  notified: number;
}

export function gamificationApi(c: ApiClient) {
  return {
    me: () => c.get<{ subjectType: GamSubject; subjectId: string }>('/gamification/me'),
    run: () => c.post<GamificationRun>('/gamification/run'),
    profile: (type: GamSubject, id: string) => c.get<GamProfile>(`/gamification/${type}/${id}`),
    markSeen: (type: GamSubject, id: string) => c.post<{ seen: number }>(`/gamification/${type}/${id}/seen`),
    insights: (athleteId: string) => c.get<GamInsights>(`/gamification/athletes/${athleteId}/insights`),
    boards: () => c.get<{ boards: BoardDefinition[]; ageCategories: string[] }>('/leaderboards'),
    board: (code: string, q: BoardQuery = {}) => c.get<Board>(`/leaderboards/${code}`, { ...q }),
  };
}

export type GamificationApi = ReturnType<typeof gamificationApi>;
