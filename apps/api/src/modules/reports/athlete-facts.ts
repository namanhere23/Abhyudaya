import { sql } from 'drizzle-orm';
import { ATTENDED, UNEXCUSED, type Period } from '@khel/core';
import type { Db } from '@khel/db';
import { NotFoundError } from '../../lib/errors';
import { rowsOf } from '../talent/sql';

export interface AthleteFacts {
  profile: {
    name: string;
    nameHi: string | null;
    humanId: string;
    dob: string;
    sex: string;
    institution: string | null;
    institutionHi: string | null;
    sport: string | null;
    sportHi: string | null;
  };
  /** Current coaches' names, kept only so drafted text can be pseudonymised. */
  coaches: { name: string; nameHi: string | null }[];
  status: { status: string; reasons: string[]; cycleEnd: string } | null;
  metrics: {
    code: string;
    nameEn: string;
    nameHi: string;
    score: number;
    band: string | null;
    asOf: string;
  }[];
  results: {
    nameEn: string;
    nameHi: string | null;
    value: number;
    unit: string;
    on: string;
    verification: string;
  }[];
  attendance: { attended: number; unexcused: number; total: number };
}

/**
 * What one athlete's period looks like (FR-DSH-04, FR-NAR-01): status at the period end, latest metric
 * scores, valid results in the period and attendance. The progress report and the AI-drafted summary both
 * read these, so the two never disagree.
 */
export async function athleteFacts(db: Db, athleteId: string, period: Period): Promise<AthleteFacts> {
  const [profile] = await rowsOf<AthleteFacts['profile']>(
    db,
    sql`select a.name_en name, a.name_hi "nameHi", a.human_id "humanId", a.date_of_birth::text dob, a.sex,
        i.name institution, i.name_hi "institutionHi", sp.name sport, sp.name_hi "sportHi"
      from athletes a left join institutions i on i.id = a.primary_institution_id
      left join sports sp on sp.id = a.primary_sport_id where a.id = ${athleteId}`,
  );
  if (!profile) throw new NotFoundError('Athlete');
  const list = (xs: readonly string[]) =>
    sql.join(
      xs.map((x) => sql`${x}`),
      sql`, `,
    );
  const [coaches, status, metrics, results, att] = await Promise.all([
    rowsOf<AthleteFacts['coaches'][number]>(
      db,
      sql`select distinct c.name_en name, c.name_hi "nameHi" from enrolments e
        join squad_coaches sc on sc.squad_id = e.squad_id and sc.deleted_at is null
          and (sc.valid_to is null or sc.valid_to >= ${period.from}::date)
        join coaches c on c.id = sc.coach_id
        where e.athlete_id = ${athleteId} and e.status = 'active' and e.deleted_at is null`,
    ),
    rowsOf<NonNullable<AthleteFacts['status']>>(
      db,
      sql`select status, reasons, cycle_end::text "cycleEnd" from progress_status
        where athlete_id = ${athleteId} and deleted_at is null and cycle_end <= ${period.to}::date
        order by cycle_end desc, created_at desc limit 1`,
    ),
    rowsOf<AthleteFacts['metrics'][number]>(
      db,
      sql`select d.code, d.name_en "nameEn", d.name_hi "nameHi", m.score, m.band, m.as_of::text "asOf" from (
          select distinct on (metric_code) metric_code, score, band, as_of from metric_scores
          where athlete_id = ${athleteId} and score is not null and deleted_at is null and as_of <= ${period.to}::date
          order by metric_code, as_of desc) m
        join metric_definitions d on d.code = m.metric_code order by d.display_order`,
    ),
    rowsOf<AthleteFacts['results'][number]>(
      db,
      sql`select t.name_en "nameEn", t.name_hi "nameHi", r.value, r.unit, r.measured_on::text "on", r.verification
        from results r join test_versions t on t.id = r.test_version_id
        where r.athlete_id = ${athleteId} and r.status = 'valid' and not r.superseded and r.deleted_at is null
          and r.measured_on between ${period.from}::date and ${period.to}::date
        order by r.measured_on, t.name_en`,
    ),
    rowsOf<AthleteFacts['attendance']>(
      db,
      sql`select count(*) filter (where at.status in (${list(ATTENDED)}))::int attended,
          count(*) filter (where at.status in (${list(UNEXCUSED)}))::int unexcused, count(*)::int total
        from attendance at join training_sessions ts on ts.id = at.session_id and ts.deleted_at is null
        where at.athlete_id = ${athleteId} and at.deleted_at is null
          and ts.session_date between ${period.from}::date and ${period.to}::date`,
    ),
  ]);
  return { profile, coaches, status: status[0] ?? null, metrics, results, attendance: att[0]! };
}
