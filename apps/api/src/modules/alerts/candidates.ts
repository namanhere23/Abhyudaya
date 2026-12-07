import { sql } from 'drizzle-orm';
import {
  absenceTrigger,
  addDays,
  assessmentOverdueTrigger,
  bmiOf,
  bmiTrigger,
  dataQualityTrigger,
  decimalAge,
  injuryOverdueTrigger,
  isoDate,
  lmsZ,
  normAt,
  progressTrigger,
  type AttendanceStatus,
  type NormRow,
  type TriggerHit,
} from '@khel/core';
import type { DbOrTx } from '@khel/db';
import type { ConfigService } from '../config/service';
import type { Subject } from './routing';

/** One subject a rule fires for, with the reason and the evidence snapshot. */
export interface Candidate extends Subject {
  subjectType: 'athlete' | 'result' | 'injury' | 'institution';
  subjectId: string;
  hit: TriggerHit;
  /** Reason values that differ in Hindi (names of tests, for example). */
  paramsHi?: Record<string, string | number>;
}

export type RuleParams = Record<string, number | string | boolean>;

const rowsOf = <T>(res: unknown): T[] => (res as { rows: T[] }).rows;

/** Active athletes with where they train: the subjects of athlete alerts. */
const ACTIVE = sql`
  select a.id, a.primary_institution_id as institution_id, i.district_id
  from athletes a left join institutions i on i.id = a.primary_institution_id
  where a.status = 'active' and a.deleted_at is null`;

const subjectOf = (r: { id: string; institution_id: string | null; district_id: string | null }) => ({
  athleteId: r.id,
  institutionId: r.institution_id,
  districtId: r.district_id,
});

async function progress(ex: DbOrTx, type: 'stalled' | 'declining', asOf: string, ids?: string[]) {
  const rows = rowsOf<{
    id: string;
    institution_id: string | null;
    district_id: string | null;
    status: string;
    cycle_end: string;
    composite_c: number | null;
    reasons: string[];
  }>(
    await ex.execute(sql`
      select x.id, x.institution_id, x.district_id, ps.status, ps.cycle_end::text, ps.composite_c, ps.reasons
      from (${ACTIVE}) x
      join lateral (
        select status, cycle_end, composite_c, reasons from progress_status
        where athlete_id = x.id and cycle_end <= ${asOf}
        order by cycle_end desc, created_at desc limit 1
      ) ps on true
      where ps.status = ${type} ${ids ? sql`and x.id in ${ids}` : sql``}`),
  );
  return rows.flatMap((r) => {
    const hit = progressTrigger(type, {
      status: r.status,
      cycleEnd: r.cycle_end,
      compositeC: r.composite_c,
      reasons: r.reasons,
    });
    return hit ? [{ subjectType: 'athlete' as const, subjectId: r.id, ...subjectOf(r), hit }] : [];
  });
}

async function absence(ex: DbOrTx, asOf: string, params: RuleParams) {
  const from = isoDate(addDays(asOf, -27));
  const rows = rowsOf<{
    id: string;
    institution_id: string | null;
    district_id: string | null;
    session_date: string;
    status: AttendanceStatus;
  }>(
    await ex.execute(sql`
      select x.id, x.institution_id, x.district_id, ts.session_date::text, at.status
      from (${ACTIVE}) x
      join attendance at on at.athlete_id = x.id
      join training_sessions ts on ts.id = at.session_id
      where ts.session_date between ${from} and ${asOf} and ts.deleted_at is null
      order by x.id, ts.session_date`),
  );
  const by = new Map<
    string,
    { sub: (typeof rows)[number]; marks: { sessionDate: string; status: AttendanceStatus }[] }
  >();
  for (const r of rows) {
    const e = by.get(r.id) ?? { sub: r, marks: [] };
    e.marks.push({ sessionDate: r.session_date, status: r.status });
    by.set(r.id, e);
  }
  return [...by.values()].flatMap(({ sub, marks }) => {
    const hit = absenceTrigger(marks, params);
    return hit ? [{ subjectType: 'athlete' as const, subjectId: sub.id, ...subjectOf(sub), hit }] : [];
  });
}

async function assessmentOverdue(ex: DbOrTx, asOf: string, params: RuleParams) {
  const rows = rowsOf<{
    id: string;
    institution_id: string | null;
    district_id: string | null;
    enrolled_on: string | null;
    last_on: string | null;
  }>(
    await ex.execute(sql`
      select x.id, x.institution_id, x.district_id,
        (select min(e.start_on)::text from enrolments e
          where e.athlete_id = x.id and e.status = 'active' and e.deleted_at is null and e.start_on <= ${asOf}) as enrolled_on,
        (select max(r.measured_on)::text from results r join test_versions tv on tv.id = r.test_version_id
          where r.athlete_id = x.id and r.status = 'valid' and not tv.is_growth and r.measured_on <= ${asOf}) as last_on
      from (${ACTIVE}) x`),
  );
  return rows.flatMap((r) => {
    if (!r.enrolled_on) return [];
    const hit = assessmentOverdueTrigger(r.last_on, r.enrolled_on, asOf, params);
    return hit ? [{ subjectType: 'athlete' as const, subjectId: r.id, ...subjectOf(r), hit }] : [];
  });
}

async function exceptional(ex: DbOrTx, asOf: string) {
  const rows = rowsOf<{
    result_id: string;
    id: string;
    institution_id: string | null;
    district_id: string | null;
    value: number;
    unit: string;
    decimals: number;
    name_en: string;
    name_hi: string;
    measured_on: string;
    verification: string;
  }>(
    await ex.execute(sql`
      select r.id as result_id, x.id, x.institution_id, x.district_id, r.value, r.unit, tv.decimals,
        tv.name_en, tv.name_hi, r.measured_on::text, r.verification
      from results r
      join (${ACTIVE}) x on x.id = r.athlete_id
      join test_versions tv on tv.id = r.test_version_id
      where r.exceptional and r.verification in ('unverified', 'evidence_attached') and r.measured_on <= ${asOf}
        and not exists (select 1 from results n where n.supersedes_id = r.id)`),
  );
  return rows.map((r) => {
    const value = r.value.toFixed(r.decimals);
    return {
      subjectType: 'result' as const,
      subjectId: r.result_id,
      ...subjectOf(r),
      hit: {
        reason: 'exceptional',
        params: { test: r.name_en, value, unit: r.unit },
        evidence: {
          resultId: r.result_id,
          value: r.value,
          unit: r.unit,
          measuredOn: r.measured_on,
          verification: r.verification,
        },
      },
      paramsHi: { test: r.name_hi },
    };
  });
}

async function dataQuality(ex: DbOrTx, asOf: string, params: RuleParams) {
  const rows = rowsOf<{ id: string; district_id: string | null; score: number | null; high: number }>(
    await ex.execute(sql`
      select i.id, i.district_id,
        (select d.score from dq_scores d where d.institution_id = i.id and d.period_end <= ${asOf}
          order by d.period_end desc limit 1) as score,
        (select count(*)::int from dq_issues q where q.institution_id = i.id and q.status = 'open'
          and q.severity = 'high' and q.created_at::date <= ${asOf}) as high
      from institutions i where i.deleted_at is null`),
  );
  return rows.flatMap((r) => {
    const hit = dataQualityTrigger(r.score, r.high, params);
    return hit
      ? [
          {
            subjectType: 'institution' as const,
            subjectId: r.id,
            athleteId: null,
            institutionId: r.id,
            districtId: r.district_id,
            hit,
          },
        ]
      : [];
  });
}

async function emergingTalent(ex: DbOrTx, asOf: string) {
  const rows = rowsOf<{
    id: string;
    institution_id: string | null;
    district_id: string | null;
    lower: number;
    signal: number;
  }>(
    await ex.execute(sql`
      select x.id, x.institution_id, x.district_id, t.lower, t.signal
      from (${ACTIVE}) x
      join lateral (
        select lower, signal, on_watchlist from talent_signals
        where athlete_id = x.id and computed_on <= ${asOf} order by computed_on desc limit 1
      ) t on t.on_watchlist`),
  );
  return rows.map((r) => ({
    subjectType: 'athlete' as const,
    subjectId: r.id,
    ...subjectOf(r),
    hit: {
      reason: 'emerging_talent',
      params: { lower: Math.round(r.lower * 10) / 10 },
      evidence: { signal: r.signal, lower: r.lower },
    },
  }));
}

async function bmi(ex: DbOrTx, config: ConfigService, asOf: string, params: RuleParams) {
  const ref = await config.get<{ heightTest: string; weightTest: string; normCode: string }>(
    'alerts.bmi_reference',
    ex,
  );
  const norms = rowsOf<NormRow & { test_code: string }>(
    await ex.execute(sql`
      select nt.test_code, nt.test_code as "testCode", nt.sex, nt.age, nt.l, nt.m, nt.s, nt.n, nt.provisional
      from norm_tables nt join norm_versions nv on nv.id = nt.norm_version_id
      where nv.is_active and nt.test_code = ${ref.normCode}`),
  );
  // Without a BMI-for-age reference there is nothing to compare against: the rule stays quiet.
  if (!norms.length) return [];
  const rows = rowsOf<{
    id: string;
    institution_id: string | null;
    district_id: string | null;
    dob: string;
    sex: string;
    height: number | null;
    weight: number | null;
    on: string | null;
  }>(
    await ex.execute(sql`
      select x.id, x.institution_id, x.district_id, a.date_of_birth::text as dob, a.sex,
        h.value as height, w.value as weight, greatest(h.measured_on, w.measured_on)::text as on
      from (${ACTIVE}) x join athletes a on a.id = x.id
      join lateral (select value, measured_on from results where athlete_id = x.id and test_code = ${ref.heightTest}
        and status = 'valid' and value is not null and measured_on <= ${asOf} order by measured_on desc, created_at desc limit 1) h on true
      join lateral (select value, measured_on from results where athlete_id = x.id and test_code = ${ref.weightTest}
        and status = 'valid' and value is not null and measured_on <= ${asOf} order by measured_on desc, created_at desc limit 1) w on true`),
  );
  return rows.flatMap((r) => {
    if (!r.height || !r.weight || !r.on) return [];
    const value = bmiOf(r.height, r.weight);
    const norm = normAt(norms, ref.normCode, r.sex, decimalAge(r.dob, r.on));
    if (!norm) return [];
    const hit = bmiTrigger(value, lmsZ(value, norm.l, norm.m, norm.s), params);
    return hit ? [{ subjectType: 'athlete' as const, subjectId: r.id, ...subjectOf(r), hit }] : [];
  });
}

async function injuryOverdue(ex: DbOrTx, asOf: string, params: RuleParams) {
  const rows = rowsOf<{
    injury_id: string;
    id: string;
    institution_id: string | null;
    district_id: string | null;
    expected: string;
    returned: string | null;
  }>(
    await ex.execute(sql`
      select j.id as injury_id, x.id, x.institution_id, x.district_id,
        j.expected_return_on::text as expected, j.returned_on::text as returned
      from injuries j join (${ACTIVE}) x on x.id = j.athlete_id
      where j.deleted_at is null and j.occurred_on <= ${asOf} and j.expected_return_on is not null
        and (j.returned_on is null or j.returned_on > ${asOf})`),
  );
  return rows.flatMap((r) => {
    const hit = injuryOverdueTrigger({ expectedReturnOn: r.expected, returnedOn: r.returned }, asOf, params);
    return hit ? [{ subjectType: 'injury' as const, subjectId: r.injury_id, ...subjectOf(r), hit }] : [];
  });
}

/**
 * Subjects the rule fires for as of a date (IST). Every loader reads only data dated on or before
 * `asOf`, so the same code raises today's alerts and replays past quarters for threshold simulation.
 */
export async function candidatesFor(
  ex: DbOrTx,
  config: ConfigService,
  type: string,
  params: RuleParams,
  asOf: string,
  athleteIds?: string[],
): Promise<Candidate[]> {
  switch (type) {
    case 'stalled':
    case 'declining':
      return progress(ex, type, asOf, athleteIds);
    case 'absence':
      return absence(ex, asOf, params);
    case 'assessment_overdue':
      return assessmentOverdue(ex, asOf, params);
    case 'exceptional_verification':
      return exceptional(ex, asOf);
    case 'data_quality':
      return dataQuality(ex, asOf, params);
    case 'emerging_talent':
      return emergingTalent(ex, asOf);
    case 'bmi_concern':
      return bmi(ex, config, asOf, params);
    case 'injury_overdue':
      return injuryOverdue(ex, asOf, params);
    default:
      return [];
  }
}
