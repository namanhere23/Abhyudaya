import type {
  WhatWorksCell,
  AlertRulePatch,
  CaseSnoozeInput,
  CaseState,
  CaseTransitionInput,
  InterventionInput,
  InterventionPatch,
  NotificationPreferences,
  UsefulnessInput,
} from '@khel/core';
import type { ApiClient } from './index';

export type Severity = 'low' | 'medium' | 'high' | 'critical';
export type Usefulness = 'useful' | 'not_useful';

/** A case as listed in the inbox (dates are ISO strings on the wire). */
export interface CaseSummary {
  id: string;
  type: string;
  state: CaseState;
  severity: Severity;
  subjectType: string;
  subjectId: string;
  athleteId: string | null;
  athleteName: string | null;
  athleteNameHi: string | null;
  humanId: string | null;
  institutionId: string | null;
  institutionName: string | null;
  institutionNameHi: string | null;
  typeName: string | null;
  typeNameHi: string | null;
  reasonEn: string;
  reasonHi: string;
  ownerUserId: string | null;
  ownerName: string | null;
  ownerRole: string;
  escalationLevel: number;
  deadlineAt: string;
  snoozedUntil: string | null;
  outcomeCode: string | null;
  dismissReasonCode: string | null;
  usefulness: Usefulness | null;
  createdAt: string;
  closedAt: string | null;
  version: number;
  /** Times the same condition fired again while this case was open. */
  repeats: number;
  overdue: boolean;
}

export interface CaseEvent {
  id: string;
  kind: string;
  fromState: string | null;
  toState: string | null;
  note: string | null;
  data: Record<string, unknown> | null;
  byName: string | null;
  at: string;
}

export interface Intervention {
  id: string;
  typeCode: string;
  ownerName: string | null;
  dueOn: string | null;
  notes: string | null;
  followUpOn: string | null;
  followUpResultId: string | null;
  status: 'planned' | 'done' | 'cancelled';
  createdAt: string;
  version: number;
}

export interface CaseDetail extends CaseSummary {
  evidence: Record<string, unknown>;
  ruleVersion: number;
  definitionEn: string;
  definitionHi: string;
  hasFollowUpResult: boolean;
  /** The longest snooze allowed (`alerts.max_snooze_days`). */
  maxSnoozeDays: number;
  events: CaseEvent[];
  interventions: Intervention[];
}

export interface CaseQuery {
  state?: 'open' | 'closed' | CaseState;
  type?: string;
  mine?: boolean;
  athleteId?: string;
  limit?: number;
}

export interface AlertRule {
  id: string;
  type: string;
  version: number;
  enabled: boolean;
  severity: Severity;
  params: Record<string, number | string | boolean>;
  ownerRole: string;
  deadlineDays: number;
  nameEn: string;
  nameHi: string;
  definitionEn: string;
  definitionHi: string;
  precision: number | null;
  useful: number;
  notUseful: number;
  open: number;
  closed: number;
}

export interface AlertSimulation {
  type: string;
  from: string;
  to: string;
  current: { alerts: number; subjects: number };
  proposed: { alerts: number; subjects: number };
  points: { asOf: string; current: number; proposed: number }[];
}

export interface CaseSaved {
  id: string;
  state: CaseState;
  version: number;
  snoozedUntil?: string | null;
}

export interface InboxNotification {
  id: string;
  template: string;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  readAt: string | null;
}

export type { WhatWorksCell };
export interface WhatWorksSummary {
  minCases: number;
  lookbackDays: number;
  cells: WhatWorksCell[];
}

export function alertsApi(c: ApiClient) {
  return {
    /** Descriptive intervention outcomes (FR-ANL-12): sport is a sport code, ageBand e.g. U14. */
    whatWorks: (q: { sport?: string; ageBand?: string } = {}) =>
      c.get<WhatWorksSummary>('/alerts/what-works', { ...q }),
    cases: {
      list: (q: CaseQuery = {}) => c.get<CaseSummary[]>('/cases', { ...q }),
      get: (id: string) => c.get<CaseDetail>(`/cases/${id}`),
      transition: (id: string, body: CaseTransitionInput) =>
        c.post<CaseSaved>(`/cases/${id}/transition`, body),
      snooze: (id: string, body: CaseSnoozeInput) => c.post<CaseSaved>(`/cases/${id}/snooze`, body),
      addIntervention: (id: string, body: InterventionInput) =>
        c.post<{ id: string }>(`/cases/${id}/interventions`, body),
      updateIntervention: (id: string, body: InterventionPatch) =>
        c.patch<{ id: string; status: Intervention['status']; version: number }>(
          `/interventions/${id}`,
          body,
        ),
      rate: (id: string, body: UsefulnessInput) =>
        c.post<{ id: string; usefulness: Usefulness }>(`/cases/${id}/usefulness`, body),
    },
    rules: {
      list: () => c.get<AlertRule[]>('/alert-rules'),
      update: (type: string, body: AlertRulePatch) =>
        c.patch<{ id: string; type: string; version: number }>(`/alert-rules/${type}`, body),
      simulate: (type: string, params: Record<string, number | string | boolean>) =>
        c.post<AlertSimulation>(`/alert-rules/${type}/simulate`, { params }),
    },
    evaluate: () =>
      c.post<{
        asOf: string;
        types: Record<string, { candidates: number; opened: number; suppressed: number }>;
      }>('/alerts/evaluate'),
  };
}
export type AlertsApi = ReturnType<typeof alertsApi>;

export function notificationsApi(c: ApiClient) {
  return {
    list: (q: { unread?: boolean; limit?: number } = {}) =>
      c.get<{ items: InboxNotification[]; unread: number }>('/notifications', { ...q }),
    read: (id: string) => c.post<{ updated: number }>(`/notifications/${id}/read`),
    readAll: () => c.post<{ updated: number }>('/notifications/read-all'),
    preferences: () => c.get<NotificationPreferences>('/notifications/preferences'),
    setPreferences: (body: NotificationPreferences) =>
      c.put<NotificationPreferences>('/notifications/preferences', body),
    setPushToken: (deviceId: string, token: string | null) =>
      c.put<void>(`/devices/${deviceId}/push-token`, { token }),
  };
}
export type NotificationsApi = ReturnType<typeof notificationsApi>;
