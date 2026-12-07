import { sql } from 'drizzle-orm';
import {
  addDays,
  attendanceRate,
  attendanceStreak,
  improvementStreak,
  scheduledSessions,
  type AttendanceStatus,
  type Facts,
} from '@khel/core';
import type { DbOrTx } from '@khel/db';
import { rowsOf } from '../talent/sql';

export interface EngineSettings {
  improvementThreshold: number;
  attendanceWindowDays: number;
  loggingWeeksLookback: number;
  recordScopes: ('institution' | 'district' | 'state')[];
  recordMinEntrants: number;
  boardTop: number;
  quarterMonths: number;
}

export interface BenchmarkLevels {
  metricLevels: { level: string; score: number }[];
}

export interface AthleteSnapshot {
  facts: Record<string, number | boolean | null>;
  /** Latest progress cycle end, for per-cycle badges. */
  cycleEnd: string | null;
  attendanceStreak: { current: number; best: number; lastOn: string | null };
  improvementStreak: { current: number; best: number; lastOn: string | null };
}

export interface CoachSnapshot {
  facts: Record<string, number | boolean | null>;
  loggingStreak: { current: number; best: number; lastOn: string | null };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const minus = (date: string, days: number) => iso(addDays(date, -days));
const ids = (xs: readonly string[]) =>
  sql.join(
    xs.map((x) => sql`${x}::uuid`),
    sql`, `,
  );
const group = <T extends { id: string }>(rows: T[]) => {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(r.id, [...(m.get(r.id) ?? []), r]);
  return m;
};

/**
 * The fact snapshot badge criteria are evaluated against (P16-T01), for many athletes at once. The fact
 * names are documented in docs and in the seed's criteria: assessments.count, sessions.attended,
 * attendance.rate4w, attendance.sessions4w, streak.attendance, streak.improvement, pr.count,
 * metric.<code>.score, metric.maxDelta, status.recovered, benchmark.reached.<level>, goals.achieved,
 * competition.medals, competition.gold.
 */
export async function athleteFacts(
  ex: DbOrTx,
  athleteIds: readonly string[],
  today: string,
  engine: EngineSettings,
  levels: BenchmarkLevels,
): Promise<Map<string, AthleteSnapshot>> {
  const out = new Map<string, AthleteSnapshot>();
  if (!athleteIds.length) return out;
  const list = ids(athleteIds);
  const windowFrom = minus(today, engine.attendanceWindowDays);
  const [assess, marks, cycles, metrics, prs, goals, medals] = await Promise.all([
    rowsOf<{ id: string; n: number }>(
      ex,
      sql`select athlete_id id, count(distinct coalesce(event_id::text, measured_on::text))::int n from results
        where athlete_id in (${list}) and status = 'valid' and not superseded and deleted_at is null
          and measured_on <= ${today}::date
        group by athlete_id`,
    ),
    rowsOf<{ id: string; on: string; status: AttendanceStatus }>(
      ex,
      sql`select a.athlete_id id, ts.session_date::text "on", a.status from attendance a
        join training_sessions ts on ts.id = a.session_id
        where a.athlete_id in (${list}) and a.deleted_at is null and ts.deleted_at is null
          and ts.session_date <= ${today}::date
        order by a.athlete_id, ts.session_date, ts.start_time nulls first`,
    ),
    rowsOf<{ id: string; cycleEnd: string; c: number | null; status: string }>(
      ex,
      sql`select distinct on (athlete_id, cycle_end) athlete_id id, cycle_end::text "cycleEnd",
          composite_c c, status from progress_status
        where athlete_id in (${list}) and deleted_at is null and cycle_end <= ${today}::date
        order by athlete_id, cycle_end, created_at desc`,
    ),
    rowsOf<{ id: string; code: string; latest: number; previous: number | null }>(
      ex,
      sql`with ranked as (
          select athlete_id, metric_code, score,
            row_number() over (partition by athlete_id, metric_code order by as_of desc) rk
          from metric_scores
          where athlete_id in (${list}) and score is not null and deleted_at is null and as_of <= ${today}::date)
        select a.athlete_id id, a.metric_code code, a.score latest, b.score previous
        from ranked a left join ranked b on b.athlete_id = a.athlete_id and b.metric_code = a.metric_code and b.rk = 2
        where a.rk = 1`,
    ),
    rowsOf<{ id: string; n: number }>(
      ex,
      sql`select athlete_id id, count(*)::int n from personal_records
        where athlete_id in (${list}) and previous_value is not null and deleted_at is null
        group by athlete_id`,
    ),
    rowsOf<{ id: string; n: number }>(
      ex,
      sql`select athlete_id id, count(*)::int n from goals
        where athlete_id in (${list}) and status = 'achieved' and deleted_at is null group by athlete_id`,
    ),
    rowsOf<{ id: string; medals: number; gold: number }>(
      ex,
      sql`select athlete_id id, count(*)::int medals, count(*) filter (where medal = 'gold')::int gold
        from competition_results
        where athlete_id in (${list}) and medal is not null and verification = 'verified' and superseded = 0
          and deleted_at is null
        group by athlete_id`,
    ),
  ]);
  const byAssess = new Map(assess.map((r) => [r.id, r.n]));
  const byMarks = group(marks);
  const byCycles = group(cycles);
  const byMetrics = group(metrics);
  const byPr = new Map(prs.map((r) => [r.id, r.n]));
  const byGoals = new Map(goals.map((r) => [r.id, r.n]));
  const byMedals = new Map(medals.map((r) => [r.id, r]));
  for (const id of athleteIds) {
    const m = byMarks.get(id) ?? [];
    const recent = m.filter((x) => x.on > windowFrom);
    const att = attendanceStreak(m.map((x) => x.status));
    const cs = (byCycles.get(id) ?? []).filter((c) => c.c !== null);
    const imp = improvementStreak(
      cs.map((c) => c.c!),
      engine.improvementThreshold,
    );
    const last = cs.at(-1);
    const prev = cs.at(-2);
    const facts: Record<string, number | boolean | null> = {
      'assessments.count': byAssess.get(id) ?? 0,
      'sessions.attended': m.filter((x) => x.status === 'present').length,
      'attendance.rate4w': attendanceRate(recent.map((x) => ({ sessionDate: x.on, status: x.status }))),
      'attendance.sessions4w': recent.filter((x) => x.status === 'present').length,
      'streak.attendance': att.current,
      'streak.improvement': imp.current,
      'pr.count': byPr.get(id) ?? 0,
      'status.recovered':
        !!last && !!prev && last.status === 'on_track' && ['stalled', 'declining'].includes(prev.status),
      'goals.achieved': byGoals.get(id) ?? 0,
      'competition.medals': byMedals.get(id)?.medals ?? 0,
      'competition.gold': byMedals.get(id)?.gold ?? 0,
    };
    let maxDelta: number | null = null;
    const ms = byMetrics.get(id) ?? [];
    for (const x of ms) {
      facts[`metric.${x.code}.score`] = x.latest;
      if (x.previous !== null) maxDelta = Math.max(maxDelta ?? -Infinity, x.latest - x.previous);
    }
    facts['metric.maxDelta'] = maxDelta;
    // Benchmark levels count metric scores (qualities built from several tests), not single test
    // percentiles: with a dozen tests, one test reaching p97 by chance is common and is no "standard".
    for (const l of levels.metricLevels)
      facts[`benchmark.reached.${l.level}`] = ms.filter((x) => x.latest >= l.score).length;
    out.set(id, {
      facts,
      cycleEnd: last?.cycleEnd ?? null,
      attendanceStreak: { ...att, lastOn: m.at(-1)?.on ?? null },
      improvementStreak: { ...imp, lastOn: last?.cycleEnd ?? null },
    });
  }
  return out;
}

export interface CoachRoster {
  coachId: string;
  athleteId: string;
}

/** Athletes currently in the coach's squads (head or assistant). */
export async function coachRosters(ex: DbOrTx, today: string): Promise<CoachRoster[]> {
  return rowsOf<CoachRoster>(
    ex,
    sql`select distinct sc.coach_id "coachId", e.athlete_id "athleteId" from squad_coaches sc
      join enrolments e on e.squad_id = sc.squad_id and e.status = 'active' and e.deleted_at is null
      join coaches c on c.id = sc.coach_id and c.active and c.deleted_at is null
      where sc.deleted_at is null and sc.valid_from <= ${today}::date
        and (sc.valid_to is null or sc.valid_to >= ${today}::date)`,
  );
}

/** Monday on or before an ISO date. */
export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return iso(addDays(date, -((d.getUTCDay() + 6) % 7)));
}

/**
 * Coach facts: coach.athletes.count, coach.athletes.improvedShare, coach.athletes.benchmarkState,
 * coach.logging.weeksFull, coach.testCoverage, coach.index.above, coach.medals.count, coach.cases.count,
 * coach.cases.onTimeShare, coach.plan.completed, coach.nominations.invited.
 */
export async function coachFacts(
  ex: DbOrTx,
  coachIds: readonly string[],
  today: string,
  now: Date,
  engine: EngineSettings,
  coverageDays: number,
  rosters: CoachRoster[],
  athletes: Map<string, AthleteSnapshot>,
): Promise<Map<string, CoachSnapshot>> {
  const out = new Map<string, CoachSnapshot>();
  if (!coachIds.length) return out;
  const list = ids(coachIds);
  // Full weeks run Monday to Sunday; the current week is not counted until it is over.
  const lastSunday = minus(mondayOf(today), 1);
  const from = minus(lastSunday, engine.loggingWeeksLookback * 7 - 1);
  const [squads, sessions, tested, index, cases, plans, invited] = await Promise.all([
    rowsOf<{ id: string; squadId: string; validFrom: string; timetable: { weekday: number }[] | null }>(
      ex,
      sql`select sc.coach_id id, sc.squad_id "squadId", sc.valid_from::text "validFrom", q.timetable
        from squad_coaches sc join squads q on q.id = sc.squad_id
        where sc.coach_id in (${list}) and sc.role = 'head' and sc.deleted_at is null
          and sc.valid_from <= ${today}::date and (sc.valid_to is null or sc.valid_to >= ${today}::date)`,
    ),
    rowsOf<{ squadId: string; on: string }>(
      ex,
      sql`select distinct squad_id "squadId", session_date::text "on" from training_sessions
        where deleted_at is null and session_date between ${from}::date and ${lastSunday}::date
          and squad_id in (select squad_id from squad_coaches where coach_id in (${list}))`,
    ),
    rowsOf<{ id: string }>(
      ex,
      sql`select distinct athlete_id id from results
        where status = 'valid' and not superseded and deleted_at is null
          and measured_on > ${minus(today, coverageDays)}::date and measured_on <= ${today}::date`,
    ),
    rowsOf<{ id: string; above: boolean }>(
      ex,
      sql`select distinct on (coach_id) coach_id id,
          bool_or(category = 'above') over (partition by coach_id, period_end) above
        from coach_summaries
        where coach_id in (${list}) and kind = 'index' and shared_at <= ${now}
        order by coach_id, period_end desc`,
    ),
    rowsOf<{ id: string; n: number; onTime: number }>(
      ex,
      sql`select c.id, count(*)::int n, count(*) filter (where k.closed_at <= k.deadline_at)::int "onTime"
        from cases k join coaches c on c.user_id = k.owner_user_id
        where c.id in (${list}) and k.closed_at is not null and k.deleted_at is null
        group by c.id`,
    ),
    rowsOf<{ id: string; n: number }>(
      ex,
      sql`select coach_id id, count(*)::int n from development_plans
        where coach_id in (${list}) and status = 'completed' group by coach_id`,
    ),
    rowsOf<{ id: string; n: number }>(
      ex,
      sql`select c.id, count(distinct n.athlete_id)::int n from nominations n
        join coaches c on c.user_id = n.nominated_by
        where c.id in (${list}) and exists (
          select 1 from watchlist_actions w where w.athlete_id = n.athlete_id and w.action = 'invite'
            and w.created_at >= n.created_at)
        group by c.id`,
    ),
  ]);
  const testedSet = new Set(tested.map((t) => t.id));
  const logged = new Map<string, Set<string>>();
  for (const s of sessions) logged.set(s.squadId, (logged.get(s.squadId) ?? new Set()).add(s.on));
  const bySquads = group(squads);
  const byIndex = new Map(index.map((r) => [r.id, r.above]));
  const byCases = new Map(cases.map((r) => [r.id, r]));
  const byPlans = new Map(plans.map((r) => [r.id, r.n]));
  const byInvited = new Map(invited.map((r) => [r.id, r.n]));
  const roster = new Map<string, string[]>();
  for (const r of rosters) roster.set(r.coachId, [...(roster.get(r.coachId) ?? []), r.athleteId]);
  for (const id of coachIds) {
    const as = roster.get(id) ?? [];
    const snaps = as.map((a) => athletes.get(a)).filter((x): x is AthleteSnapshot => !!x);
    // Improved: the athlete's latest progress cycle met the improvement threshold.
    const withProgress = snaps.filter((s) => s.improvementStreak.lastOn !== null).length;
    const improved = snaps.filter((s) => s.improvementStreak.current > 0).length;
    // Logging weeks, newest first: a week is full when every head squad logged every timetabled day.
    const weeks: boolean[] = [];
    for (let w = 0; w < engine.loggingWeeksLookback; w++) {
      const end = minus(lastSunday, w * 7);
      const start = minus(end, 6);
      let expected = 0;
      let full = true;
      for (const q of bySquads.get(id) ?? []) {
        if (q.validFrom > start) continue;
        const e = scheduledSessions(q.timetable ?? [], minus(start, 1), end);
        expected += e;
        const n = [...(logged.get(q.squadId) ?? [])].filter((d) => d >= start && d <= end).length;
        if (n < e) full = false;
      }
      weeks.push(expected > 0 && full);
    }
    const streak = improvementStreak(
      [...weeks].reverse().map((f) => (f ? 1 : 0)),
      1,
    );
    const k = byCases.get(id);
    const facts: Record<string, number | boolean | null> = {
      'coach.athletes.count': as.length,
      'coach.athletes.improvedShare': withProgress ? improved / withProgress : null,
      'coach.athletes.benchmarkState': snaps.filter(
        (s) => Number(s.facts['benchmark.reached.state'] ?? 0) > 0,
      ).length,
      'coach.logging.weeksFull': streak.current,
      'coach.testCoverage': as.length ? as.filter((a) => testedSet.has(a)).length / as.length : null,
      'coach.index.above': byIndex.get(id) ?? false,
      'coach.medals.count': snaps.reduce((n, s) => n + Number(s.facts['competition.medals'] ?? 0), 0),
      'coach.cases.count': k?.n ?? 0,
      'coach.cases.onTimeShare': k?.n ? k.onTime / k.n : null,
      'coach.plan.completed': byPlans.get(id) ?? 0,
      'coach.nominations.invited': byInvited.get(id) ?? 0,
    };
    out.set(id, { facts, loggingStreak: { ...streak, lastOn: weeks[0] ? lastSunday : null } });
  }
  return out;
}

export type { Facts };
