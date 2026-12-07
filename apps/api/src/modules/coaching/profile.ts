import { sql } from 'drizzle-orm';
import { addDays, attendanceRate, istToday, scheduledSessions, type AttendanceStatus } from '@khel/core';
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

  async profile(user: AuthUser, coachId: string, now = new Date()) {
    const coach = await this.coaches.get(user, coachId);
    const windows = await this.config.get<ProfileWindows>('coaching.profile');
    const today = istToday(now);
    const from = isoMinus(today, windows.activityDays);
    const squads = await rowsOf<{
      id: string;
      name: string;
      sportId: string;
      sportName: string;
      sportNameHi: string;
      institutionName: string;
      role: 'head' | 'assistant';
      validFrom: string;
      timetable: { weekday: number }[];
      athletes: number;
    }>(
      this.db,
      sql`select q.id, q.name, sp.id "sportId", sp.name "sportName", sp.name_hi "sportNameHi",
          i.name "institutionName", sc.role, sc.valid_from::text "validFrom", q.timetable,
          (select count(*)::int from enrolments e where e.squad_id = q.id and e.status = 'active' and e.deleted_at is null) athletes
        from squad_coaches sc
        join squads q on q.id = sc.squad_id
        join sports sp on sp.id = q.sport_id
        join institutions i on i.id = q.institution_id
        where sc.coach_id = ${coachId} and sc.deleted_at is null and sc.valid_from <= ${today}::date
          and (sc.valid_to is null or sc.valid_to >= ${today}::date)
        order by sp.name, q.name`,
    );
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
    const [sessions, marks, athletes] = await Promise.all([
      rowsOf<{ squad_id: string; n: number }>(
        this.db,
        sql`select squad_id, count(distinct (session_date, coalesce(start_time, '')))::int n from training_sessions
          where squad_id in (${squadIds}) and deleted_at is null and session_date > ${from}::date
            and session_date <= ${today}::date
          group by squad_id`,
      ),
      rowsOf<{ session_date: string; status: AttendanceStatus }>(
        this.db,
        sql`select ts.session_date::text session_date, a.status from attendance a
          join training_sessions ts on ts.id = a.session_id
          where ts.squad_id in (${squadIds}) and a.deleted_at is null and ts.deleted_at is null
            and ts.session_date > ${from}::date and ts.session_date <= ${today}::date`,
      ),
      rowsOf<{ id: string }>(
        this.db,
        sql`select distinct athlete_id id from enrolments
          where squad_id in (${squadIds}) and status = 'active' and deleted_at is null`,
      ),
    ]);
    const loggedBy = new Map(sessions.map((x) => [x.squad_id, x.n]));
    let expected = 0;
    let logged = 0;
    for (const q of squads) {
      const start = later(from, isoMinus(q.validFrom, 1));
      const e = scheduledSessions(q.timetable ?? [], start, today);
      expected += e;
      // Sessions beyond the timetable (extra sessions) do not lift the rate above 100%.
      logged += Math.min(loggedBy.get(q.id) ?? 0, e);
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
            and r.measured_on > ${isoMinus(today, windows.coverageDays)}::date`,
      ),
      rowsOf<{ status: string; n: number }>(
        this.db,
        sql`select status, count(*)::int n from (
            select distinct on (athlete_id) athlete_id, status from progress_status
            where athlete_id in (${ids}) and is_latest and deleted_at is null
            order by athlete_id, cycle_end desc) x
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
            where m.athlete_id in (${ids}) and m.score is not null and m.deleted_at is null)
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
