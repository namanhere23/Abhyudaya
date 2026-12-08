import { sql, type SQL } from 'drizzle-orm';
import {
  addDays,
  attendanceRate,
  istToday,
  scheduledSessions,
  type AttendanceStatus,
  type Period,
} from '@khel/core';
import type { Db } from '@khel/db';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { CoachService } from '../registry/coaches';
import { rowsOf } from '../talent/sql';

export interface ProfileWindows {
  activityDays: number;
  coverageDays: number;
}

const isoMinus = (iso: string, days: number) => addDays(iso, -days).toISOString().slice(0, 10);
const later = (a: string, b: string) => (a > b ? a : b);

/**
 * The coach profile aggregate (FR-COA-01): the registry record plus how the coach's squads are doing now
 * — logging and attendance over the last `activityDays`, test coverage, the athletes' status mix and how
 * their metric scores moved between their last two assessments. Visible to the coach and to users above
 * them in scope (`coaches.view`).
 */
export class CoachProfile {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly coaches: CoachService,
  ) {}

  async profile(user: AuthUser, coachId: string, at: Date | Period = new Date()) {
    const coach = await this.coaches.get(user, coachId);
    const windows = await this.config.get<ProfileWindows>('coaching.profile');
    const period = at instanceof Date ? undefined : at;
    const today = at instanceof Date ? istToday(at) : at.to;
    const from = period ? isoMinus(period.from, 1) : isoMinus(today, windows.activityDays);
    const coverageFrom = period ? from : isoMinus(today, windows.coverageDays);
    // Attribute each historical fact only while the coach and athlete overlapped in the same squad.
    const roster = period
      ? sql`select e.athlete_id, e.squad_id,
        greatest(e.start_on, sc.valid_from, ${period.from}::date) starts,
        least(e.end_on, sc.valid_to, ${today}::date) ends
      from enrolments e join squad_coaches sc on sc.squad_id = e.squad_id
      where sc.coach_id = ${coachId} and sc.deleted_at is null and e.deleted_at is null`
      : null;
    const duringAssignment = (athlete: SQL, day: SQL) =>
      roster
        ? sql`and exists (
      select 1 from (${roster}) cohort where cohort.athlete_id = ${athlete} and ${day} between starts and ends)`
        : sql``;
    const assignments = await rowsOf<{
      id: string;
      name: string;
      sportId: string;
      sportName: string;
      sportNameHi: string;
      institutionName: string;
      role: 'head' | 'assistant';
      validFrom: string;
      validTo: string | null;
      timetable: { weekday: number }[];
      athletes: number;
    }>(
      this.db,
      sql`select q.id, q.name, sp.id "sportId", sp.name "sportName", sp.name_hi "sportNameHi",
          i.name "institutionName", sc.role, sc.valid_from::text "validFrom", sc.valid_to::text "validTo", q.timetable,
          ${
            roster
              ? sql`(select count(distinct athlete_id)::int from (${roster}) cohort
            where cohort.squad_id = q.id and starts <= ends)`
              : sql`(select count(*)::int from enrolments e
            where e.squad_id = q.id and e.status = 'active' and e.deleted_at is null)`
          } athletes
        from squad_coaches sc
        join squads q on q.id = sc.squad_id
        join sports sp on sp.id = q.sport_id
        join institutions i on i.id = q.institution_id
        where sc.coach_id = ${coachId} and sc.deleted_at is null and sc.valid_from <= ${today}::date
          and (sc.valid_to is null or sc.valid_to >= ${period?.from ?? today}::date)
        order by sp.name, q.name, sc.valid_from`,
    );
    const squads = [...new Map(assignments.map((q) => [q.id, q])).values()];
    const empty = {
      coach,
      windows,
      squads: [],
      athletes: 0,
      logging: { expected: 0, logged: 0, rate: null },
      attendance: { marks: 0, rate: null },
      testCoverage: { tested: 0, athletes: 0, rate: null },
      statusMix: {},
      metrics: [],
    };
    if (!squads.length) return empty;
    const squadIds = sql.join(
      squads.map((q) => sql`${q.id}::uuid`),
      sql`, `,
    );
    const assignedOnSessionDay = period
      ? sql`and exists (select 1 from squad_coaches sc
      where sc.squad_id = ts.squad_id and sc.coach_id = ${coachId} and sc.deleted_at is null
      and sc.valid_from <= ts.session_date and (sc.valid_to is null or sc.valid_to >= ts.session_date))`
      : sql``;
    const [sessions, marks, athletes] = await Promise.all([
      rowsOf<{ squad_id: string; n: number }>(
        this.db,
        sql`select squad_id, count(distinct (session_date, coalesce(start_time, '')))::int n from training_sessions ts
          where squad_id in (${squadIds}) and deleted_at is null and session_date > ${from}::date
            and session_date <= ${today}::date ${assignedOnSessionDay}
          group by squad_id`,
      ),
      rowsOf<{ session_date: string; status: AttendanceStatus }>(
        this.db,
        sql`select ts.session_date::text session_date, a.status from attendance a
          join training_sessions ts on ts.id = a.session_id
          where ts.squad_id in (${squadIds}) and a.deleted_at is null and ts.deleted_at is null
            and ts.session_date > ${from}::date and ts.session_date <= ${today}::date ${assignedOnSessionDay}`,
      ),
      rowsOf<{ id: string }>(
        this.db,
        roster
          ? sql`select distinct athlete_id id from (${roster}) cohort where starts <= ends`
          : sql`select distinct athlete_id id from enrolments where squad_id in (${squadIds}) and status = 'active' and deleted_at is null`,
      ),
    ]);
    const loggedBy = new Map(sessions.map((x) => [x.squad_id, x.n]));
    let expected = 0;
    let logged = 0;
    const lastAssigned = new Map<string, string>();
    const expectedBySquad = new Map<string, number>();
    for (const q of assignments) {
      const start = later(lastAssigned.get(q.id) ?? from, isoMinus(q.validFrom, 1));
      const end = q.validTo && q.validTo < today ? q.validTo : today;
      if (end <= start) continue;
      lastAssigned.set(q.id, end);
      expectedBySquad.set(
        q.id,
        (expectedBySquad.get(q.id) ?? 0) + scheduledSessions(q.timetable ?? [], start, end),
      );
    }
    for (const [id, e] of expectedBySquad) {
      expected += e;
      // Sessions beyond the timetable (extra sessions) do not lift the rate above 100%.
      logged += Math.min(loggedBy.get(id) ?? 0, e);
    }
    if (!athletes.length)
      return {
        ...empty,
        squads,
        logging: { expected, logged, rate: expected ? logged / expected : null },
      };
    const ids = sql.join(
      athletes.map((a) => sql`${a.id}::uuid`),
      sql`, `,
    );
    const [tested, status, metrics] = await Promise.all([
      rowsOf<{ n: number }>(
        this.db,
        sql`select count(distinct r.athlete_id)::int n from results r
          where r.athlete_id in (${ids}) and r.status = 'valid' and not r.superseded and r.deleted_at is null
            and r.measured_on > ${coverageFrom}::date and r.measured_on <= ${today}::date
            ${duringAssignment(sql`r.athlete_id`, sql`r.measured_on`)}`,
      ),
      rowsOf<{ status: string; n: number }>(
        this.db,
        sql`select status, count(*)::int n from (
            select distinct on (athlete_id) athlete_id, status from progress_status ps
            where athlete_id in (${ids}) and deleted_at is null
              and ${period ? sql`cycle_end between ${period.from}::date and ${period.to}::date` : sql`is_latest`}
              ${duringAssignment(sql`ps.athlete_id`, sql`ps.cycle_end`)}
            order by athlete_id, cycle_end desc, created_at desc) x
          group by status`,
      ),
      rowsOf<{
        code: string;
        nameEn: string;
        nameHi: string;
        latestMean: number;
        meanChange: number | null;
        n: number;
      }>(
        this.db,
        sql`with ranked as (
            select m.athlete_id, m.metric_code, m.score,
              row_number() over (partition by m.athlete_id, m.metric_code order by m.as_of desc) rk
            from metric_scores m
            where m.athlete_id in (${ids}) and m.score is not null and m.deleted_at is null
              ${duringAssignment(sql`m.athlete_id`, sql`m.as_of`)})
          select d.code, d.name_en "nameEn", d.name_hi "nameHi",
            avg(a.score)::float8 "latestMean",
            avg(a.score - b.score)::float8 "meanChange",
            count(b.score)::int n
          from ranked a
          join metric_definitions d on d.code = a.metric_code
          left join ranked b on b.athlete_id = a.athlete_id and b.metric_code = a.metric_code and b.rk = 2
          where a.rk = 1
          group by d.code, d.name_en, d.name_hi, d.display_order
          order by d.display_order`,
      ),
    ]);
    const nTested = tested[0]?.n ?? 0;
    return {
      coach,
      windows,
      squads,
      athletes: athletes.length,
      logging: { expected, logged, rate: expected ? logged / expected : null },
      attendance: {
        marks: marks.length,
        rate: attendanceRate(marks.map((m) => ({ sessionDate: m.session_date, status: m.status }))),
      },
      testCoverage: { tested: nTested, athletes: athletes.length, rate: nTested / athletes.length },
      statusMix: Object.fromEntries(status.map((x) => [x.status, x.n])),
      metrics,
    };
  }
}
