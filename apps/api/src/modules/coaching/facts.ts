import { sql } from 'drizzle-orm';
import { attendanceRate, monthsBetween, type AttendanceStatus } from '@khel/core';
import type { DbOrTx } from '@khel/db';
import { rowsOf } from '../talent/sql';

/** One athlete under one coach in one sport, over the review window (PRD §15.8). */
export interface CoachAthleteFact {
  coachId: string;
  sportId: string;
  athleteId: string;
  institutionId: string;
  /** Mean composite c of the cycles that ended while the athlete trained under this coach; null without one. */
  c: number | null;
  cycles: number;
  exposureMonths: number;
  /** Still enrolled at the period end, or moved on by transfer. */
  retained: boolean;
  attendance: { attended: number; rated: number };
  covariates: Record<string, number | null>;
  /** For the context panel. */
  baselineZ: number | null;
  age: number;
}

interface Overlap {
  coach_id: string;
  sport_id: string;
  athlete_id: string;
  institution_id: string;
  squad_id: string;
  residential: boolean;
  status: string;
  end_on: string | null;
  f: string;
  t: string;
}

const years = (from: string, to: string) => monthsBetween(from, to) / 12;

/**
 * Facts for every coach-sport unit over (windowStart, periodEnd]: who trained under the coach and for
 * how long, their conditional progress in that time, attendance, retention and context covariates.
 * `facilityIndex(institutionId, sportId)` supplies the Facility Index (registry service).
 */
export async function coachFacts(
  ex: DbOrTx,
  windowStart: string,
  periodEnd: string,
  facilityIndex: (institutionId: string, sportId: string) => number | null,
): Promise<CoachAthleteFact[]> {
  const overlaps = await rowsOf<Overlap>(
    ex,
    sql`
    select * from (
      select sc.coach_id, q.sport_id, e.athlete_id, q.institution_id, q.id squad_id, e.residential, e.status,
        e.end_on::text end_on,
        greatest(sc.valid_from, e.start_on, ${windowStart}::date)::text f,
        least(coalesce(sc.valid_to, ${periodEnd}::date), coalesce(e.end_on, ${periodEnd}::date), ${periodEnd}::date)::text t
      from squad_coaches sc
      join squads q on q.id = sc.squad_id
      join enrolments e on e.squad_id = q.id and e.deleted_at is null
      join coaches c on c.id = sc.coach_id and c.deleted_at is null
      where sc.deleted_at is null and sc.role = 'head'
    ) o where o.t > o.f`,
  );
  if (!overlaps.length) return [];
  const athleteIds = [...new Set(overlaps.map((o) => o.athlete_id))];
  const squadIds = [...new Set(overlaps.map((o) => o.squad_id))];
  const ids = sql.join(
    athleteIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const squads = sql.join(
    squadIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const [cycles, people, maturity, marks, groups] = await Promise.all([
    rowsOf<{
      athlete_id: string;
      sport_id: string | null;
      cycle_end: string;
      composite_c: number | null;
      c_by_test: Record<string, { z1: number }>;
    }>(
      ex,
      sql`select distinct on (ps.athlete_id, ps.cycle_end) ps.athlete_id, ps.sport_id, ps.cycle_end::text cycle_end,
        ps.composite_c, ps.c_by_test
      from progress_status ps
      where ps.athlete_id in (${ids}) and ps.deleted_at is null
        and ps.cycle_end > ${windowStart}::date and ps.cycle_end <= ${periodEnd}::date
      order by ps.athlete_id, ps.cycle_end, ps.created_at desc`,
    ),
    rowsOf<{ id: string; dob: string; sex: string; first_start: string | null }>(
      ex,
      sql`select a.id, a.date_of_birth::text dob, a.sex,
        (select min(e.start_on)::text from enrolments e where e.athlete_id = a.id and e.deleted_at is null) first_start
      from athletes a where a.id in (${ids})`,
    ),
    rowsOf<{ athlete_id: string; offset_years: number }>(
      ex,
      sql`select distinct on (m.athlete_id) m.athlete_id, m.offset_years from maturity_estimates m
      where m.athlete_id in (${ids}) and m.measured_on <= ${periodEnd}::date
      order by m.athlete_id, m.measured_on desc`,
    ),
    rowsOf<{ athlete_id: string; squad_id: string; session_date: string; status: AttendanceStatus }>(
      ex,
      sql`select a.athlete_id, ts.squad_id, ts.session_date::text session_date, a.status
      from attendance a join training_sessions ts on ts.id = a.session_id
      where a.deleted_at is null and ts.deleted_at is null and ts.squad_id in (${squads})
        and ts.session_date > ${windowStart}::date and ts.session_date <= ${periodEnd}::date`,
    ),
    rowsOf<{ squad_id: string; n: number }>(
      ex,
      sql`select e.squad_id, count(*)::int n from enrolments e
      where e.squad_id in (${squads}) and e.deleted_at is null and e.start_on <= ${periodEnd}::date
        and (e.end_on is null or e.end_on > ${periodEnd}::date)
      group by e.squad_id`,
    ),
  ]);
  const cyclesOf = new Map<string, typeof cycles>();
  for (const c of cycles) cyclesOf.set(c.athlete_id, [...(cyclesOf.get(c.athlete_id) ?? []), c]);
  const person = new Map(people.map((p) => [p.id, p]));
  const offset = new Map(maturity.map((m) => [m.athlete_id, m.offset_years]));
  const groupSize = new Map(groups.map((g) => [g.squad_id, g.n]));
  const marksOf = new Map<string, typeof marks>();
  for (const m of marks) {
    const k = `${m.athlete_id}:${m.squad_id}`;
    marksOf.set(k, [...(marksOf.get(k) ?? []), m]);
  }

  // One unit per coach, sport and athlete; an athlete may have several overlapping spells.
  const spells = new Map<string, Overlap[]>();
  for (const o of overlaps) {
    const k = `${o.coach_id}:${o.sport_id}:${o.athlete_id}`;
    spells.set(k, [...(spells.get(k) ?? []), o]);
  }
  const out: CoachAthleteFact[] = [];
  for (const list of spells.values()) {
    const first = list[0]!;
    const latest = [...list].sort((a, b) => b.t.localeCompare(a.t))[0]!;
    const within = (d: string) => list.some((o) => d > o.f && d <= o.t);
    const mine = (cyclesOf.get(first.athlete_id) ?? [])
      .filter((c) => (c.sport_id === null || c.sport_id === first.sport_id) && within(c.cycle_end))
      .sort((a, b) => a.cycle_end.localeCompare(b.cycle_end));
    const withC = mine.filter((c) => c.composite_c !== null && Number.isFinite(c.composite_c));
    const z1s = Object.values(withC[0]?.c_by_test ?? {})
      .map((x) => x.z1)
      .filter((z) => Number.isFinite(z));
    const baselineZ = z1s.length ? z1s.reduce((a, z) => a + z, 0) / z1s.length : null;
    const exposureMonths = list.reduce((a, o) => a + monthsBetween(o.f, o.t), 0);
    const attendanceMarks = list.flatMap((o) =>
      (marksOf.get(`${o.athlete_id}:${o.squad_id}`) ?? []).filter(
        (m) => m.session_date > o.f && m.session_date <= o.t,
      ),
    );
    const attended = attendanceMarks.filter(
      (m) => m.status === 'present' || m.status === 'competition',
    ).length;
    const rate = attendanceRate(
      attendanceMarks.map((m) => ({ sessionDate: m.session_date, status: m.status })),
    );
    const rated = rate === null ? 0 : Math.round(attended / rate);
    const p = person.get(first.athlete_id);
    const age = p ? years(p.dob, latest.t) : 0;
    out.push({
      coachId: first.coach_id,
      sportId: first.sport_id,
      athleteId: first.athlete_id,
      institutionId: latest.institution_id,
      c: withC.length ? withC.reduce((a, x) => a + x.composite_c!, 0) / withC.length : null,
      cycles: withC.length,
      exposureMonths,
      retained: list.some((o) => o.status === 'transferred' || o.end_on === null || o.end_on > periodEnd),
      attendance: { attended, rated },
      baselineZ,
      age,
      covariates: {
        baseline_z: baselineZ,
        age,
        female: p ? (p.sex === 'F' ? 1 : 0) : null,
        maturity_offset: offset.get(first.athlete_id) ?? null,
        training_age: p?.first_start ? years(p.first_start, latest.t) : null,
        exposure_months: exposureMonths,
        sessions_attended: attended,
        facility_index: facilityIndex(latest.institution_id, first.sport_id),
        residential: latest.residential ? 1 : 0,
        group_size: groupSize.get(latest.squad_id) ?? null,
      },
    });
  }
  return out;
}
