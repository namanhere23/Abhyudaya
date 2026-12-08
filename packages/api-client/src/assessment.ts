import type {
  AssessmentEventInput,
  FeedbackSettings,
  MeasurementMethod,
  NormRow,
  ResultFeedback,
  ResultPayload,
  TestVersionInput,
  VerificationState,
} from '@khel/core';
import type { ApiClient } from './index';

/* ---------------------------------- shapes ---------------------------------- */

export type EventStatus = 'planned' | 'in_progress' | 'submitted' | 'locked';
export type ResultStatus = 'valid' | 'absent' | 'injured' | 'invalid';
export type EventAction = 'start' | 'submit' | 'lock' | 'reopen';
export type DueState = 'never' | 'not_due' | 'due' | 'overdue';

export interface PlausibilityBand {
  sex?: ('F' | 'M' | 'X')[];
  ageMin: number;
  ageMax: number;
  min: number;
  max: number;
}

export interface TestDefinition {
  id: string;
  testId: string;
  testCode: string;
  version: number;
  nameEn: string;
  nameHi: string;
  quality: string;
  unit: string;
  direction: 'higher' | 'lower';
  decimals: number;
  protocolEn: string;
  protocolHi: string;
  equipment: string | null;
  attempts: number;
  scoringRule: 'best' | 'mean' | 'last';
  plausibility: PlausibilityBand[];
  typicalError: number;
  minAge: number;
  maxAge: number;
  sportCodes: string[];
  methods: MeasurementMethod[];
  isGrowth: boolean;
  videoKind: string | null;
  sortOrder: number;
  validFrom: string;
  active: boolean;
}

export interface TestDetail {
  current: TestDefinition;
  versions: { id: string; version: number; validFrom: string; createdAt: string; results: number }[];
}

export interface Battery {
  id: string;
  code: string;
  nameEn: string;
  nameHi: string;
  sportId: string | null;
  sportCode: string | null;
  sportName: string | null;
  sportNameHi: string | null;
  sex: string | null;
  ageMin: number;
  ageMax: number;
  priority: number;
  active: boolean;
  tests: string[];
}

export interface AssessmentEvent {
  id: string;
  institutionId: string;
  institutionName: string;
  squadId: string | null;
  squadName: string | null;
  batteryId: string | null;
  batteryCode: string | null;
  batteryName: string | null;
  batteryNameHi: string | null;
  name: string | null;
  scheduledOn: string;
  heldOn: string | null;
  surface: string | null;
  indoor: boolean | null;
  temperatureC: number | null;
  timingMethod: MeasurementMethod | null;
  administratorUserId: string | null;
  status: EventStatus;
  version: number;
  /** Results entered (corrections not counted twice). */
  results: number;
  /** Exceptional results still waiting for verification. */
  held: number;
}

export interface StationResult {
  measuredOn: string;
  id: string;
  testVersionId: string;
  attempts: number[];
  value: number | null;
  method: MeasurementMethod;
  status: ResultStatus;
  statusReason: string | null;
  exceptional: boolean;
  verification: VerificationState;
  confirmedOutlier: boolean;
  supersedesId: string | null;
}

export interface StationAthlete {
  id: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  sex: string;
  dateOfBirth: string;
  age: number;
  batteryId: string | null;
  canRecord: boolean;
  /** Last valid result per test before this day, on the electronic-timing scale. */
  previous: Record<string, number>;
  /** This day's current result per test. */
  results: Record<string, StationResult>;
}

export interface StationView {
  retestWindowDays: number;
  event: AssessmentEvent;
  tests: TestDefinition[];
  batteries: { id: string; code: string; nameEn: string; nameHi: string; tests: string[] }[];
  settings: FeedbackSettings;
  norms: NormRow[];
  athletes: StationAthlete[];
}

export interface SavedResult {
  id: string;
  value: number | null;
  status: ResultStatus;
  exceptional: boolean;
  verification: VerificationState;
  created: boolean;
  feedback: ResultFeedback | null;
}

export interface AthleteResult {
  id: string;
  eventId: string | null;
  testCode: string;
  testVersion: number;
  testName: string;
  testNameHi: string;
  direction: 'higher' | 'lower';
  attempts: number[];
  value: number | null;
  unit: string;
  method: MeasurementMethod;
  measuredOn: string;
  status: ResultStatus;
  statusReason: string | null;
  exceptional: boolean;
  verification: VerificationState;
  hasEvidence: boolean;
  confirmedOutlier: boolean;
  supersedesId: string | null;
  superseded: boolean;
  createdAt: string;
}

export interface HeldResult {
  id: string;
  athleteId: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  institutionName: string | null;
  testCode: string;
  testName: string;
  testNameHi: string;
  value: number | null;
  unit: string;
  method: MeasurementMethod;
  measuredOn: string;
  eventId: string | null;
  verification: VerificationState;
  hasEvidence: boolean;
}

export interface DueView {
  today: string;
  interval: { min: number; max: number };
  alertDays: number | null;
  counts: Record<DueState | 'alert', number>;
  athletes: {
    id: string;
    humanId: string;
    nameEn: string;
    nameHi: string | null;
    institutionId: string | null;
    institutionName: string | null;
    lastAssessedOn: string | null;
    state: DueState;
    daysSince: number | null;
    dueFrom: string | null;
    alert: boolean;
  }[];
}

export interface EvidenceUpload {
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  dataBase64: string;
}

export interface EventQuery {
  from?: string;
  to?: string;
  status?: EventStatus;
  institutionId?: string;
  squadId?: string;
}

export type EventUpdate = Partial<Omit<AssessmentEventInput, 'id' | 'institutionId' | 'squadId'>> & {
  heldOn?: string | null;
  version: number;
};

type Q = Record<string, string | number | boolean | undefined | null>;

/* ----------------------------------- calls ----------------------------------- */

export function assessmentApi(c: ApiClient) {
  return {
    tests: {
      list: () => c.get<TestDefinition[]>('/assessments/tests'),
      get: (code: string) => c.get<TestDetail>(`/assessments/tests/${code}`),
      /** Saves the edit as the test's next version. */
      save: (code: string, body: TestVersionInput) =>
        c.put<TestDefinition>(`/assessments/tests/${code}`, body),
    },
    batteries: () => c.get<Battery[]>('/assessments/batteries'),
    events: {
      list: (q: EventQuery = {}) => c.get<AssessmentEvent[]>('/assessments/events', q as Q),
      get: (id: string) => c.get<AssessmentEvent>(`/assessments/events/${id}`),
      /** Plans a test day with a client-made UUID v7 id (a retry returns the same event). */
      create: (body: AssessmentEventInput) => c.post<AssessmentEvent>('/assessments/events', body),
      update: (id: string, body: EventUpdate) => c.patch<AssessmentEvent>(`/assessments/events/${id}`, body),
      act: (id: string, action: EventAction) =>
        c.post<AssessmentEvent>(`/assessments/events/${id}/actions`, { action }),
      station: (id: string) => c.get<StationView>(`/assessments/events/${id}/station`),
      /** The printable score sheets as an HTML document. */
      sheetHtml: (id: string) =>
        c.download(`/assessments/events/${id}/sheet.html`).then((b) => new TextDecoder().decode(b)),
      attachSheetPhoto: (id: string, file: EvidenceUpload) =>
        c.post<{ fileId: string }>(`/assessments/events/${id}/sheet-photo`, file),
      sheetPhoto: (id: string) => c.download(`/assessments/events/${id}/sheet-photo`),
    },
    due: (q: { institutionId?: string; squadId?: string; state?: DueState | 'alert' } = {}) =>
      c.get<DueView>('/assessments/due', q as Q),
    results: {
      record: (body: ResultPayload) => c.post<SavedResult>('/results', body),
      forAthlete: (athleteId: string, testCode?: string) =>
        c.get<AthleteResult[]>(`/athletes/${athleteId}/results`, { testCode }),
      held: (toVerify = false) => c.get<HeldResult[]>('/results/held', { toVerify: toVerify || undefined }),
      attachEvidence: (id: string, file: EvidenceUpload) =>
        c.post<{ fileId: string }>(`/results/${id}/evidence`, file),
      evidence: (id: string) => c.download(`/results/${id}/evidence`),
      verify: (id: string, decision: 'verified' | 'rejected', note?: string) =>
        c.post<{ id: string; verification: 'verified' | 'rejected' }>(`/results/${id}/verification`, {
          decision,
          note: note || undefined,
        }),
    },
  };
}

export type AssessmentApi = ReturnType<typeof assessmentApi>;
