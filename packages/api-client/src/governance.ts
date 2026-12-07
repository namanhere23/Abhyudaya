import type { ConsentPurpose, ProgressStatus, Role, ScopeLevel } from '@khel/core';
import type { ApiClient } from './index';
import type { MetricSummary } from './analytics';
import type { GamLevel, PersonalRecordView } from './gamification';
import type { RoadmapItem } from './insights';

/* --------------------------------- portal --------------------------------- */

export interface PortalAthlete {
  id: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  institutionName: string | null;
  institutionNameHi: string | null;
  consentPurposes: ConsentPurpose[];
}

export interface PortalView {
  athlete: {
    id: string;
    humanId: string;
    nameEn: string;
    nameHi: string | null;
    age: number;
    sportName: string | null;
    sportNameHi: string | null;
    institutionName: string | null;
    institutionNameHi: string | null;
    coach: { nameEn: string; nameHi: string | null } | null;
    squad: string | null;
  };
  status: { status: ProgressStatus; reason: string | null; cycleEnd: string } | null;
  metrics: MetricSummary[];
  tests: {
    testCode: string;
    nameEn: string;
    nameHi: string;
    unit: string;
    decimals: number;
    value: number;
    percentile: number;
  }[];
  goals: {
    id: string;
    titleEn: string;
    titleHi: string | null;
    targetValue: number | null;
    unit: string | null;
    targetDate: string;
    status: 'active' | 'proposed' | 'achieved' | 'missed' | 'cancelled';
    percent: number | null;
    onSchedule: boolean | null;
    /** The coach's note on the goal: the feedback the athlete and family read. */
    notes: string | null;
  }[];
  nextTarget: RoadmapItem | null;
  upcomingTests: {
    id: string;
    name: string | null;
    scheduledOn: string;
    batteryNameEn: string | null;
    batteryNameHi: string | null;
  }[];
  upcomingCompetitions: {
    id: string;
    name: string;
    nameHi: string | null;
    level: string;
    startOn: string;
    endOn: string;
    venue: string | null;
  }[];
  /** The latest reviewed summary per language. */
  summaries: {
    lang: 'en' | 'hi';
    text: string;
    period: string | null;
    generator: 'llm' | 'template';
    approvedBy: { name: string; nameHi: string | null } | null;
    approvedAt: string | null;
  }[];
  gamification: {
    level: GamLevel | null;
    xp: number;
    badges: {
      code: string;
      icon: string;
      tier: string;
      nameEn: string;
      nameHi: string;
      lastAwardedAt: string | null;
    }[];
    personalRecords: PersonalRecordView[];
    /** Distance to records; another athlete's record never carries a name. */
    records: {
      testCode: string;
      nameEn: string;
      nameHi: string;
      unit: string;
      decimals: number;
      scopeLevel: string;
      value: number;
      held: boolean;
      best: number;
      holderName: string | null;
    }[];
  } | null;
  wellness: { enabled: boolean; lastCheckinOn: string | null };
  /** Shown before a family withdraws consent: how soon every device stops. */
  withdrawalEffectHours: number;
  contact: {
    name: string;
    nameHi: string | null;
    address: string | null;
    head: {
      title: string;
      titleHi: string | null;
      name: string;
      nameHi: string | null;
      phone: string | null;
    } | null;
  } | null;
}

export function portalApi(c: ApiClient) {
  return {
    athletes: () => c.get<PortalAthlete[]>('/portal/athletes'),
    view: (athleteId: string) => c.get<PortalView>(`/portal/athletes/${athleteId}`),
    withdrawConsent: (athleteId: string, purposes: ConsentPurpose[]) =>
      c.post<{ purposes: ConsentPurpose[] }>(`/portal/athletes/${athleteId}/consents/withdraw`, { purposes }),
  };
}
export type PortalApi = ReturnType<typeof portalApi>;

/* ------------------------------- governance ------------------------------- */

export interface Grievance {
  id: string;
  ackNumber: string;
  category: string;
  description: string;
  submitterName: string;
  subjectType: string | null;
  subjectId: string | null;
  status: 'open' | 'resolved';
  dueAt: string;
  daysLeft: number | null;
  overdue: boolean;
  resolution: string | null;
  resolvedAt: string | null;
  createdAt: string;
  handlerName?: string | null;
}

export type DprKind = 'access' | 'correction' | 'erasure' | 'nomination';

export interface DprRequest {
  id: string;
  ref: string;
  kind: DprKind;
  athleteId: string | null;
  requesterName: string;
  details: string | null;
  status: 'open' | 'completed' | 'refused';
  dueAt: string;
  daysLeft: number | null;
  overdue: boolean;
  response: string | null;
  closedAt: string | null;
  createdAt: string;
  athlete?: { humanId: string; nameEn: string; nameHi: string | null } | null;
}

export interface ConsentRecord {
  id: string;
  athleteId: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  noticeVersion: string;
  purposes: ConsentPurpose[];
  withdrawnPurposes: ConsentPurpose[];
  method: string;
  givenAt: string;
  withdrawnAt: string | null;
  guardianName: string | null;
}

export function governanceApi(c: ApiClient) {
  return {
    grievances: {
      list: (q: { status?: 'open' | 'resolved' } = {}) => c.get<Grievance[]>('/grievances', { ...q }),
      submit: (body: { category: string; description: string; athleteId?: string }) =>
        c.post<Grievance>('/grievances', body),
      resolve: (id: string, resolution: string) =>
        c.post<Grievance>(`/grievances/${id}/resolve`, { resolution }),
    },
    requests: {
      list: (q: { status?: 'open' | 'closed'; kind?: DprKind } = {}) =>
        c.get<DprRequest[]>('/privacy/requests', { ...q }),
      file: (body: { kind: DprKind; athleteId: string; details: string }) =>
        c.post<DprRequest>('/privacy/requests', body),
      close: (id: string, body: { outcome: 'completed' | 'refused'; response: string }) =>
        c.post<DprRequest>(`/privacy/requests/${id}/close`, body),
    },
    consents: (q: { purpose?: ConsentPurpose; withdrawn?: boolean; limit?: number } = {}) =>
      c.get<ConsentRecord[]>('/privacy/consents', {
        ...q,
        withdrawn: q.withdrawn === undefined ? undefined : String(q.withdrawn),
      }),
  };
}
export type GovernanceApi = ReturnType<typeof governanceApi>;

/* ---------------------------------- admin --------------------------------- */

export type MasterEntity =
  | 'sports'
  | 'sport_events'
  | 'batteries'
  | 'metric_definitions'
  | 'metric_test_mappings'
  | 'benchmarks'
  | 'records'
  | 'badge_definitions'
  | 'level_definitions'
  | 'leaderboard_definitions'
  | 'focus_area_rules'
  | 'reason_codes';

export interface MasterField {
  name: string;
  type: 'text' | 'int' | 'number' | 'bool' | 'date' | 'json' | 'enum' | 'ref' | 'uuid';
  required: boolean;
  nullable: boolean;
  editable: boolean;
  /** Set once on create (codes are permanent). */
  immutable: boolean;
  options?: string[];
  ref?: MasterEntity;
}

export interface MasterTable {
  key: MasterEntity;
  fields: MasterField[];
  readOnly: boolean;
  effectiveDated: boolean;
  rows: ({ id: string } & Record<string, unknown>)[];
  refs: Record<string, { id: string; label: string }[]>;
}

export interface FeatureFlag {
  key: string;
  default: boolean;
  description: string | null;
  overrides: {
    institutionId: string;
    institutionName: string;
    institutionNameHi: string | null;
    value: boolean;
    updatedAt: string;
  }[];
}

export interface AuditEvent {
  seq: number;
  at: string;
  actorUserId: string | null;
  actorRole: string | null;
  actorName: string | null;
  action: string;
  objectType: string;
  objectId: string | null;
  ip: string | null;
  details: unknown;
}

export interface AuditQuery {
  objectType?: string;
  objectId?: string;
  actorUserId?: string;
  action?: string;
  from?: string;
  to?: string;
  beforeSeq?: number;
  limit?: number;
}

export interface PositionRow {
  id: string;
  title: string;
  titleHi: string | null;
  role: Role;
  scopeLevel: ScopeLevel;
  scopeId: string | null;
  isActive: boolean;
  holderUserId: string | null;
  holderName: string | null;
  holderPhone: string | null;
}

export function adminApi(c: ApiClient) {
  return {
    master: {
      catalogue: () =>
        c.get<{ key: MasterEntity; rows: number; readOnly: boolean; effectiveDated: boolean }[]>(
          '/admin/master',
        ),
      table: (key: MasterEntity) => c.get<MasterTable>(`/admin/master/${key}`),
      create: (key: MasterEntity, values: Record<string, unknown>, reason: string) =>
        c.post<Record<string, unknown>>(`/admin/master/${key}`, { values, reason }),
      update: (key: MasterEntity, id: string, values: Record<string, unknown>, reason: string) =>
        c.patch<Record<string, unknown>>(`/admin/master/${key}/${id}`, { values, reason }),
      setWeights: (body: {
        metricCode: string;
        sportCode: string | null;
        weights: { testCode: string; weight: number }[];
        reason: string;
      }) =>
        c.put<{
          before: { testCode: string; weight: number }[];
          after: { testCode: string; weight: number }[];
          validFrom: string;
        }>('/admin/master/metric-weights', body),
    },
    flags: {
      list: () => c.get<FeatureFlag[]>('/admin/flags'),
      set: (key: string, institutionId: string, value: boolean | null, reason: string) =>
        c.put<{ key: string; institutionId: string; value: boolean | null; effective: boolean }>(
          `/admin/flags/${key}/institutions/${institutionId}`,
          { value, reason },
        ),
    },
    audit: {
      search: (q: AuditQuery = {}) => c.get<AuditEvent[]>('/admin/audit', { ...q }),
      verify: () =>
        c.get<{ ok: boolean; checked: number; brokenAtSeq: number | null; reason: string | null }>(
          '/admin/audit/verify',
        ),
    },
    users: {
      positions: (q: { q?: string; limit?: number } = {}) =>
        c.get<PositionRow[]>('/users/positions', { ...q }),
      transfer: (positionId: string, userId: string) =>
        c.post<{ positionId: string; previousHolderUserId: string | null; holderUserId: string }>(
          `/users/positions/${positionId}/transfer`,
          { userId },
        ),
      setActive: (userId: string, active: boolean) => c.put<void>(`/users/${userId}/active`, { active }),
      create: (body: {
        displayName: string;
        displayNameHi?: string;
        phone?: string;
        email?: string;
        role: Role;
        scopeLevel: ScopeLevel;
        scopeId: string | null;
        title: string;
        titleHi?: string;
      }) => c.post<{ userId: string; positionId: string }>('/users', body),
    },
    fullExport: () => c.download('/admin/export/full'),
    resetDemo: () => c.post<{ removed: Record<string, number>; created: unknown }>('/admin/demo/reset'),
  };
}
export type AdminApi = ReturnType<typeof adminApi>;
