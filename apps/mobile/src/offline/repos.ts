import type { TimetableSlot } from '../lib/training';
import type { LocalGoal, LocalMetricScore, LocalProgress, LocalResultValue } from '../lib/performance';
import type { OfflineStore, RecordSyncState } from './store';

export interface Squad {
  id: string;
  name: string;
  institutionId: string;
  institutionName: string;
  defaultPresent: boolean;
  athleteCount: number;
  /** Weekly slots (weekday 0 = Sunday); empty until the phone has pulled squads with timetables. */
  timetable: TimetableSlot[];
}
export interface Athlete {
  id: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  dateOfBirth: string;
  sex: string;
  status: string;
  /** Purposes in force, synced from the server (PRD FR-REG-08); training needs development monitoring. */
  consentPurposes?: string[];
  consentStatus?: string;
  primaryInstitutionId?: string | null;
}
export interface Session {
  id: string;
  squadId: string;
  sessionDate: string;
  actualMinutes: number;
  squadRpe: number;
  load?: number;
  typeTags?: string[];
  notes?: string | null;
}
export interface Mark {
  id: string;
  sessionId: string;
  athleteId: string;
  status: string;
  reason?: string | null;
  /** The athlete's own effort (pass-around mode); null follows the squad effort. */
  rpe?: number | null;
}

type Row = Record<string, unknown>;
const byName = (a: { nameEn?: unknown; name?: unknown }, b: { nameEn?: unknown; name?: unknown }) =>
  String(a.nameEn ?? a.name ?? '').localeCompare(String(b.nameEn ?? b.name ?? ''));

async function activeAthleteIds(store: OfflineStore, squadId?: string): Promise<Set<string>> {
  const enrolments = squadId
    ? await store.list<Row>('enrolments', { field: 'squadId', equals: squadId })
    : await store.list<Row>('enrolments');
  return new Set(enrolments.filter((e) => e.status === 'active').map((e) => String(e.athleteId)));
}

/** Squads on this phone (a coach's own squads), with institution and active athlete count. */
export async function squads(store: OfflineStore): Promise<Squad[]> {
  const [rows, institutions, enrolments] = await Promise.all([
    store.list<Row>('squads'),
    store.list<Row>('institutions'),
    store.list<Row>('enrolments'),
  ]);
  const inst = new Map(institutions.map((i) => [String(i.id), i]));
  return rows
    .filter((q) => q.active !== false)
    .map((q) => {
      const i = inst.get(String(q.institutionId));
      return {
        id: String(q.id),
        name: String(q.name),
        institutionId: String(q.institutionId),
        institutionName: String(i?.name ?? ''),
        defaultPresent: i?.defaultPresent !== false,
        athleteCount: enrolments.filter((e) => e.squadId === q.id && e.status === 'active').length,
        timetable: Array.isArray(q.timetable) ? (q.timetable as TimetableSlot[]) : [],
      };
    })
    .sort(byName);
}

export async function squadAthletes(store: OfflineStore, squadId: string): Promise<Athlete[]> {
  const ids = await activeAthleteIds(store, squadId);
  const all = await store.list<Athlete>('athletes');
  return all.filter((a) => ids.has(a.id)).sort(byName);
}

/** Every athlete on the phone, with the squads they are active in. */
export async function athletes(store: OfflineStore): Promise<(Athlete & { squadIds: string[] })[]> {
  const [all, enrolments] = await Promise.all([store.list<Athlete>('athletes'), store.list<Row>('enrolments')]);
  return all
    .filter((a) => a.status !== 'merged')
    .map((a) => ({
      ...a,
      squadIds: enrolments
        .filter((e) => e.athleteId === a.id && e.status === 'active')
        .map((e) => String(e.squadId)),
    }))
    .sort(byName);
}

export interface SessionSummary extends Session {
  present: number;
  marked: number;
  sync: RecordSyncState;
}

/** Sessions on a date with attendance counts and their sync state (for the per-record badge). */
export async function sessionsOn(store: OfflineStore, date: string): Promise<SessionSummary[]> {
  const sessions = (await store.list<Session>('training_sessions', { field: 'sessionDate', equals: date })).sort(
    (a, b) => a.squadId.localeCompare(b.squadId),
  );
  return Promise.all(
    sessions.map(async (s) => {
      const marks = await store.list<Mark>('attendance', { field: 'sessionId', equals: s.id });
      return {
        ...s,
        present: marks.filter((m) => m.status === 'present').length,
        marked: marks.length,
        sync: await store.syncStateOf('training_sessions', s.id),
      };
    }),
  );
}

export const attendanceFor = (store: OfflineStore, sessionId: string) =>
  store.list<Mark>('attendance', { field: 'sessionId', equals: sessionId });

export interface AthleteDetail {
  athlete: Athlete;
  institutionName: string | null;
  squads: { id: string; name: string; institutionName: string }[];
  /** Attendance on sessions stored on the phone (the last 30 synced days or so). */
  attendance: { present: number; marked: number };
}

/** An athlete with squads and attendance, or null when the athlete is not on this phone. */
export async function athleteDetail(store: OfflineStore, id: string): Promise<AthleteDetail | null> {
  const athlete = await store.get<Athlete>('athletes', id);
  if (!athlete || athlete.status === 'merged') return null;
  const [enrolments, mySquads, institution, marks] = await Promise.all([
    store.list<Row>('enrolments', { field: 'athleteId', equals: id }),
    squads(store),
    athlete.primaryInstitutionId ? store.get<Row>('institutions', athlete.primaryInstitutionId) : null,
    store.list<Mark>('attendance', { field: 'athleteId', equals: id }),
  ]);
  const active = new Set(enrolments.filter((e) => e.status === 'active').map((e) => String(e.squadId)));
  return {
    athlete,
    institutionName: institution ? String(institution.name ?? '') : null,
    squads: mySquads
      .filter((q) => active.has(q.id))
      .map((q) => ({ id: q.id, name: q.name, institutionName: q.institutionName })),
    attendance: { present: marks.filter((m) => m.status === 'present').length, marked: marks.length },
  };
}

/** Finds an athlete on the phone by permanent ID (from a scanned card or typed in). */
export async function athleteByHumanId(store: OfflineStore, humanId: string): Promise<Athlete | null> {
  const wanted = humanId.trim().toUpperCase();
  const all = await store.list<Athlete>('athletes');
  return all.find((a) => a.humanId.toUpperCase() === wanted && a.status !== 'merged') ?? null;
}

/* ------------------------------- test day (P09) ------------------------------- */

export interface TestDayAthleteRow extends Athlete {
  /** The sport of the athlete's enrolment in the squad (picks a sport battery offline). */
  sportId: string | null;
}

/** The squad's active athletes with the sport of their enrolment (the squad's sport if the enrolment has none). */
export async function testDayAthletes(store: OfflineStore, squadId: string): Promise<TestDayAthleteRow[]> {
  const [enrolments, all, squad] = await Promise.all([
    store.list<Row>('enrolments', { field: 'squadId', equals: squadId }),
    store.list<Athlete>('athletes'),
    store.get<Row>('squads', squadId),
  ]);
  const sportOf = new Map(
    enrolments
      .filter((e) => e.status === 'active')
      .map((e) => [String(e.athleteId), (e.sportId ?? squad?.sportId ?? null) as string | null]),
  );
  return all
    .filter((a) => sportOf.has(a.id) && a.status !== 'merged')
    .map((a) => ({ ...a, sportId: sportOf.get(a.id) ?? null }))
    .sort(byName);
}

/** Results on the phone (pulled for athletes in scope, plus results written here and not yet synced). */
export const localResults = <T = Row>(store: OfflineStore) => store.list<T>('results');

export interface LocalEvent {
  id: string;
  squadId: string | null;
  institutionId: string;
  batteryId: string | null;
  name: string | null;
  scheduledOn: string;
  status: string;
}

/** Planned or running test days of a squad, soonest first. */
export async function openEvents(store: OfflineStore, squadId: string): Promise<LocalEvent[]> {
  const rows = await store.list<LocalEvent>('assessment_events', { field: 'squadId', equals: squadId });
  return rows
    .filter((e) => e.status === 'planned' || e.status === 'in_progress')
    .sort((a, b) => a.scheduledOn.localeCompare(b.scheduledOn));
}

/* ------------------------------ analytics (P10) ------------------------------ */

/**
 * The athlete's progress status per cycle and metric scores (computed by the server and synced), goals (P11)
 * and results, from which goal progress is computed on the phone.
 */
export async function athleteAnalytics(store: OfflineStore, athleteId: string) {
  const [progress, scores, goals, results] = await Promise.all([
    store.list<LocalProgress>('progress_status', { field: 'athleteId', equals: athleteId }),
    store.list<LocalMetricScore>('metric_scores', { field: 'athleteId', equals: athleteId }),
    store.list<LocalGoal>('goals', { field: 'athleteId', equals: athleteId }),
    store.list<LocalResultValue>('results', { field: 'athleteId', equals: athleteId }),
  ]);
  return { progress, scores, goals, results };
}
