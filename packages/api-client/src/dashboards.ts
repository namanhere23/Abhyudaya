import type { ApiClient } from './index';

export type NodeLevel = 'state' | 'division' | 'district' | 'institution' | 'squad';
export type ChildLevel = Exclude<NodeLevel, 'state'> | 'athlete';

export interface NodeRef {
  level: NodeLevel;
  id: string | null;
  name: string;
  nameHi: string | null;
}

export interface DashboardPeriod {
  kind: 'month' | 'quarter';
  key: string;
  from: string;
  to: string;
}

export interface KpiTile {
  code: string;
  nameEn: string;
  nameHi: string;
  definitionEn: string;
  definitionHi: string;
  unit: 'percent' | 'count' | 'score' | 'index' | string;
  better: 'higher' | 'lower' | null;
  value: number | null;
  previous: number | null;
  change: number | null;
  trend: 'better' | 'worse' | 'same' | null;
}

export interface DashboardChild {
  id: string;
  name: string;
  nameHi: string | null;
  athletes: number;
  tested: number;
  withStatus: number;
  stalled: number;
  onTrack: number;
  testCoverage: number | null;
  attendanceRate: number | null;
  openCases: number;
  dqScore: number | null;
  facilityIndex: number | null;
  status: string | null;
}

export interface MapDistrict {
  id: string;
  name: string;
  nameHi: string | null;
  lat: number | null;
  lng: number | null;
  athletes: number;
  testCoverage: number | null;
  stalledRate: number | null;
}

export interface DashboardSummary {
  node: NodeRef;
  path: NodeRef[];
  childLevel: ChildLevel;
  period: DashboardPeriod;
  previousPeriod: DashboardPeriod;
  dataAsOf: string | null;
  generatedAt: string;
  kpis: KpiTile[];
  statusMix: Record<string, number>;
  children: DashboardChild[];
  funnelLevels: number[];
  trends: {
    period: string;
    testCoverage: number | null;
    stalledRate: number | null;
    attendanceRate: number | null;
    caseOnTime: number | null;
  }[];
  pipeline: { signals: number; watchlist: number; invited: number; nominated: number; selected: number };
  relativeAge: { q1: number; q2: number; q3: number; q4: number };
  deadlines: { closed: number; onTime: number; open: number; overdue: number };
  metrics: { code: string; nameEn: string; nameHi: string; mean: number; n: number }[];
  map: { districts: MapDistrict[]; breaks: { testCoverage: number[]; stalledRate: number[] } } | null;
  institution: {
    untested: number;
    upcomingEvents: { id: string; name: string; on: string; status: string }[];
    facilities: {
      index: number | null;
      items: number;
      poor: number;
      inspectionsDue: number;
      missing: string[];
    };
  } | null;
}

export interface SummaryQuery {
  level?: NodeLevel;
  id?: string;
  period?: string;
}

export interface SavedView {
  id: string;
  name: string;
  path: string;
  filters: Record<string, unknown>;
  isDefault: boolean;
  createdAt: string;
}

/* ---------------------------------- facilities ---------------------------------- */

export type FacilityConditionCode = 'good' | 'fair' | 'poor' | 'unavailable';

export interface FacilityOverview {
  intervalDays: number;
  summary: {
    institutions: number;
    meanIndex: number | null;
    items: number;
    poor: number;
    inspectionsDue: number;
    openRequests: number;
  };
  conditionMix: Record<string, number>;
  trend: { period: string; meanIndex: number | null }[];
  institutions: {
    id: string;
    name: string;
    nameHi: string | null;
    districtId: string;
    districtName: string;
    index: number | null;
    sports: { sportCode: string; index: number | null; missing: string[] }[];
    items: {
      id: string;
      facilityTypeCode: string;
      count: number;
      condition: FacilityConditionCode;
      lastInspectedOn: string | null;
      inspectionDue: boolean;
    }[];
    poor: number;
    inspectionsDue: number;
    openRequests: number;
  }[];
}

export interface InspectionRecord {
  id: string;
  inspectedOn: string;
  condition: FacilityConditionCode;
  notes: string | null;
  inspectorUserId: string | null;
}

/* --------------------------------- data quality --------------------------------- */

export type DqAction = 'verified' | 'corrected' | 'dismissed' | 'retest_requested';

export interface DqIssue {
  id: string;
  kind: string;
  severity: 'low' | 'medium' | 'high' | string;
  status: 'open' | 'resolved' | 'dismissed' | string;
  institutionId: string | null;
  institutionName: string | null;
  districtName: string | null;
  subjectType: string;
  subjectId: string | null;
  athleteId: string | null;
  athleteName: string | null;
  details: Record<string, unknown>;
  resolution: string | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  updatedAt: string;
}

export interface DqIssueQuery {
  status?: 'open' | 'resolved' | 'dismissed';
  kind?: string;
  severity?: 'low' | 'medium' | 'high';
  institutionId?: string;
  limit?: number;
  offset?: number;
}

export interface DqScores {
  mean: number | null;
  institutions: {
    institutionId: string;
    name: string;
    districtName: string;
    score: number;
    periodEnd: string;
    components: Record<string, number>;
    history: { periodEnd: string; score: number }[];
  }[];
}

/* ------------------------------- reports and exports ------------------------------- */

export type ReportKind =
  'institution_monthly' | 'district_monthly' | 'state_quarterly' | 'athlete_progress' | 'coach_review_pack';

export interface ReportJob {
  id: string;
  kind: ReportKind | string;
  scopeLevel: string;
  scopeId: string | null;
  subjectName: string | null;
  period: string;
  lang: string;
  status: 'queued' | 'running' | 'ready' | 'failed' | string;
  error: string | null;
  scheduled: boolean;
  createdAt: string;
  finishedAt: string | null;
}

export interface ReportSchedule {
  id: string;
  kind: ReportKind | string;
  scopeLevel: string;
  scopeId: string | null;
  frequency: string;
  lang: string;
  recipients: string[];
  createdAt: string;
}

export type ExportDataset = 'athletes' | 'results' | 'dashboard';

export interface ExportFilters {
  institutionId?: string;
  districtId?: string;
  sportId?: string;
  testCode?: string;
  from?: string;
  to?: string;
  level?: NodeLevel;
  id?: string;
  period?: string;
}

export interface ExportRequestView {
  id: string;
  dataset: ExportDataset | string;
  format: 'csv' | 'xlsx' | string;
  filters: Record<string, unknown>;
  rowCount: number;
  status: 'pending' | 'approved' | 'rejected' | 'ready' | string;
  reason: string | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface PendingExport {
  id: string;
  dataset: string;
  format: string;
  filters: Record<string, unknown>;
  rowCount: number;
  reason: string | null;
  createdAt: string;
  userName: string | null;
  positionTitle: string | null;
}

/** Dashboards, facility monitoring, data quality, reports and exports (P17). */
export function dashboardsApi(c: ApiClient) {
  return {
    summary: (q: SummaryQuery = {}) => c.get<DashboardSummary>('/dashboards/summary', { ...q }),
    savedViews: {
      list: () => c.get<SavedView[]>('/saved-views'),
      create: (body: {
        name: string;
        path: string;
        filters?: Record<string, unknown>;
        isDefault?: boolean;
      }) => c.post<SavedView>('/saved-views', body),
      remove: (id: string) => c.delete<{ id: string; deleted: boolean }>(`/saved-views/${id}`),
    },
    facilities: {
      overview: (q: { districtId?: string; institutionId?: string } = {}) =>
        c.get<FacilityOverview>('/facilities/overview', { ...q }),
      inspections: (facilityId: string) => c.get<InspectionRecord[]>(`/facilities/${facilityId}/inspections`),
      inspect: (
        facilityId: string,
        body: { inspectedOn: string; condition: FacilityConditionCode; notes?: string },
      ) =>
        c.post<{ id: string; facilityId: string; current: boolean }>(
          `/facilities/${facilityId}/inspections`,
          body,
        ),
    },
    dataQuality: {
      issues: (q: DqIssueQuery = {}) =>
        c.get<{
          items: DqIssue[];
          counts: { status: string; kind: string; n: number }[];
          total: number | null;
        }>('/data-quality/issues', { ...q }),
      act: (id: string, body: { action: DqAction; note: string }) =>
        c.post<{ id: string; status: string; resolution: string; notified: number }>(
          `/data-quality/issues/${id}/action`,
          body,
        ),
      scores: (q: { institutionId?: string; history?: number } = {}) =>
        c.get<DqScores>('/data-quality/scores', { ...q }),
    },
    reports: {
      list: () => c.get<ReportJob[]>('/reports'),
      generate: (body: { kind: ReportKind; subjectId?: string; period?: string; lang?: 'en' | 'hi' }) =>
        c.post<{ id: string; status: string; period: string; fileName: string }>('/reports', body),
      /** The report PDF as bytes. */
      file: (id: string) => c.download(`/reports/${id}/file`),
      schedules: () => c.get<ReportSchedule[]>('/report-schedules'),
      schedule: (body: { kind: ReportKind; subjectId?: string; lang?: 'en' | 'hi'; recipients: string[] }) =>
        c.post<{ id: string }>('/report-schedules', body),
      unschedule: (id: string) => c.delete<{ id: string; active: boolean }>(`/report-schedules/${id}`),
    },
    exports: {
      mine: () => c.get<ExportRequestView[]>('/exports'),
      request: (body: {
        dataset: ExportDataset;
        format?: 'csv' | 'xlsx';
        filters?: ExportFilters;
        reason?: string;
        lang?: 'en' | 'hi';
      }) => c.post<ExportRequestView>('/exports', body),
      pending: () => c.get<PendingExport[]>('/exports/pending'),
      decide: (id: string, body: { decision: 'approve' | 'reject'; note?: string }) =>
        c.post<ExportRequestView>(`/exports/${id}/decision`, body),
      /** The export file (CSV or Excel) as bytes. */
      file: (id: string) => c.download(`/exports/${id}/file`),
    },
  };
}

export type DashboardsApi = ReturnType<typeof dashboardsApi>;
