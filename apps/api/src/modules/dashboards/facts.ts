import { sql } from 'drizzle-orm';
import { addDays, ATTENDED, UNEXCUSED, type ProgressStatus } from '@khel/core';
import type { DbOrTx } from '@khel/db';
import { rowsOf } from '../talent/sql';
import { nodeCondition, type NodeLevel, type Place } from './nodes';

const isoMinus = (iso: string, days: number) => addDays(iso, -days).toISOString().slice(0, 10);
const list = (xs: readonly string[]) =>
  sql.join(
    xs.map((x) => sql`${x}`),
    sql`, `,
  );

export interface AthleteFact extends Place {
  athleteId: string;
  name: string;
  nameHi: string | null;
  dob: string;
  sex: string;
  tested: boolean;
  status: ProgressStatus | null;
}

/**
 * Athletes enrolled inside the node on day `on` (one row each, from their primary enrolment), whether
 * they had a valid result in the `coverageDays` before, and their latest progress status by then.
 */
export async function athletesOn(
  ex: DbOrTx,
  node: { level: NodeLevel; id: string | null },
  on: string,
  coverageDays: number,
): Promise<AthleteFact[]> {
  return rowsOf<AthleteFact>(
    ex,
    sql`select e.athlete_id "athleteId", e.squad_id "squadId", e.institution_id "institutionId",
        i.district_id "districtId", d.division_id "divisionId", a.name_en name, a.name_hi "nameHi",
        a.date_of_birth::text dob, a.sex,
        exists (select 1 from results r where r.athlete_id = e.athlete_id and r.status = 'valid' and not r.superseded
          and r.deleted_at is null and r.measured_on > ${isoMinus(on, coverageDays)}::date and r.measured_on <= ${on}::date) tested,
        (select ps.status from progress_status ps where ps.athlete_id = e.athlete_id and ps.deleted_at is null
          and ps.cycle_end <= ${on}::date order by ps.cycle_end desc, ps.created_at desc limit 1) status
      from (select distinct on (athlete_id) * from enrolments
            where deleted_at is null and start_on <= ${on}::date and (end_on is null or end_on >= ${on}::date)
            order by athlete_id, is_primary desc, start_on desc) e
      join athletes a on a.id = e.athlete_id and a.deleted_at is null
      join institutions i on i.id = e.institution_id
      join districts d on d.id = i.district_id
      where ${nodeCondition(node)}`,
  );
}

export interface AttendanceRow extends Place {
  athleteId: string;
  attended: number;
  unexcused: number;
}

/** Attendance marks in [from, to] inside the node, per athlete and squad (attended vs unexcused). */
export async function attendanceIn(
  ex: DbOrTx,
  node: { level: NodeLevel; id: string | null },
  from: string,
  to: string,
): Promise<AttendanceRow[]> {
  return rowsOf<AttendanceRow>(
    ex,
    sql`select at.athlete_id "athleteId", ts.squad_id "squadId", q.institution_id "institutionId",
        i.district_id "districtId", d.division_id "divisionId",
        count(*) filter (where at.status in (${list(ATTENDED)}))::int attended,
        count(*) filter (where at.status in (${list(UNEXCUSED)}))::int unexcused
      from attendance at
      join training_sessions ts on ts.id = at.session_id and ts.deleted_at is null
      join squads q on q.id = ts.squad_id
      join institutions i on i.id = q.institution_id
      join districts d on d.id = i.district_id
      where at.deleted_at is null and ts.session_date between ${from}::date and ${to}::date
        and ${nodeCondition(node, sql`ts.squad_id`)}
      group by at.athlete_id, ts.squad_id, q.institution_id, i.district_id, d.division_id`,
  );
}

export interface CaseRow {
  id: string;
  athleteId: string | null;
  institutionId: string | null;
  districtId: string | null;
  divisionId: string | null;
  createdAt: string;
  closedAt: string | null;
  /** Closed by its deadline (null while open). */
  onTime: boolean | null;
  /** Still open and past its deadline at `now`. */
  overdue: boolean;
  severity: string;
}

/** Cases that were open at some time in [from, to] (opened before its end, not closed before its start). */
export async function casesAround(ex: DbOrTx, from: string, to: string, now: Date): Promise<CaseRow[]> {
  return rowsOf<CaseRow>(
    ex,
    sql`select c.id, c.athlete_id "athleteId", c.institution_id "institutionId",
        coalesce(c.district_id, i.district_id) "districtId", d.division_id "divisionId",
        (c.created_at at time zone 'Asia/Kolkata')::date::text "createdAt",
        (c.closed_at at time zone 'Asia/Kolkata')::date::text "closedAt",
        case when c.closed_at is null then null else c.closed_at <= c.deadline_at end "onTime",
        (c.closed_at is null and c.deadline_at < ${now}) overdue, c.severity
      from cases c
      left join institutions i on i.id = c.institution_id
      left join districts d on d.id = coalesce(c.district_id, i.district_id)
      where c.deleted_at is null and (c.created_at at time zone 'Asia/Kolkata')::date <= ${to}::date
        and (c.closed_at is null or (c.closed_at at time zone 'Asia/Kolkata')::date >= ${from}::date)`,
  );
}

export interface InstitutionPlace {
  institutionId: string;
  name: string;
  nameHi: string | null;
  districtId: string;
  divisionId: string;
}

/** Institutions inside the node (active ones), with their district and division. */
export async function institutionsIn(ex: DbOrTx, node: { level: NodeLevel; id: string | null }) {
  const squad = node.level === 'squad';
  return rowsOf<InstitutionPlace>(
    ex,
    sql`select i.id "institutionId", i.name, i.name_hi "nameHi", i.district_id "districtId", d.division_id "divisionId"
      from institutions i join districts d on d.id = i.district_id
      where i.active and ${squad ? sql`i.id = (select institution_id from squads where id = ${node.id})` : nodeCondition(node)}`,
  );
}

/** The latest Data Quality Score of each institution on or before a day. */
export async function dqScoresOn(ex: DbOrTx, institutionIds: string[], on: string) {
  if (!institutionIds.length) return new Map<string, number>();
  const rows = await rowsOf<{ id: string; score: number }>(
    ex,
    sql`select distinct on (institution_id) institution_id id, score from dq_scores
      where institution_id in (${sql.join(
        institutionIds.map((x) => sql`${x}::uuid`),
        sql`, `,
      )}) and period_end <= ${on}::date
      order by institution_id, period_end desc`,
  );
  return new Map(rows.map((r) => [r.id, r.score]));
}

/** SQL: ids of athletes enrolled inside the node on a day (same rule as `athletesOn`). */
export const nodeAthletes = (node: { level: NodeLevel; id: string | null }, on: string) =>
  sql`select e.athlete_id from (select distinct on (athlete_id) * from enrolments
      where deleted_at is null and start_on <= ${on}::date and (end_on is null or end_on >= ${on}::date)
      order by athlete_id, is_primary desc, start_on desc) e
    join athletes a on a.id = e.athlete_id and a.deleted_at is null
    join institutions i on i.id = e.institution_id
    where ${nodeCondition(node)}`;
