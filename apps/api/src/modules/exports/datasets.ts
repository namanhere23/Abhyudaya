import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '@khel/db';
import type { DashboardService } from '../dashboards/service';
import type { NodeLevel } from '../dashboards/nodes';
import type { AuthUser } from '../../policy/types';
import { rowsOf } from '../talent/sql';

export const DATASETS = ['athletes', 'results', 'dashboard'] as const;
export type Dataset = (typeof DATASETS)[number];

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

export interface Table {
  columns: string[];
  rows: Record<string, unknown>[];
  /** Distinct athletes in the file: the size that needs approval above the configured limit. */
  athleteRows: number;
}

/**
 * `scope` is a condition on the `athletes` table for the requester's data.export rule (never break-glass:
 * an export must not carry records outside the user's own scope).
 */
function athleteWhere(scope: SQL, f: ExportFilters): SQL {
  return sql.join(
    [
      sql`athletes.deleted_at is null`,
      scope,
      f.institutionId ? sql`athletes.primary_institution_id = ${f.institutionId}` : undefined,
      f.districtId
        ? sql`athletes.primary_institution_id in (select id from institutions where district_id = ${f.districtId})`
        : undefined,
      f.sportId ? sql`athletes.primary_sport_id = ${f.sportId}` : undefined,
    ].filter((x): x is SQL => !!x),
    sql` and `,
  );
}

/** Counts first, so a large export can wait for approval before any row is read. */
export async function countRows(
  db: Db,
  dataset: Exclude<Dataset, 'dashboard'>,
  scope: SQL,
  f: ExportFilters,
) {
  const where = athleteWhere(scope, f);
  if (dataset === 'athletes') {
    const [r] = await rowsOf<{ n: number }>(db, sql`select count(*)::int n from athletes where ${where}`);
    return { rows: r!.n, athletes: r!.n };
  }
  const [r] = await rowsOf<{ n: number; a: number }>(
    db,
    sql`select count(*)::int n, count(distinct r.athlete_id)::int a from results r
      join athletes on athletes.id = r.athlete_id
      where ${where} and r.deleted_at is null and not r.superseded ${resultFilter(f)}`,
  );
  return { rows: r!.n, athletes: r!.a };
}

const resultFilter = (f: ExportFilters) =>
  sql`${f.testCode ? sql`and r.test_code = ${f.testCode}` : sql``}
    ${f.from ? sql`and r.measured_on >= ${f.from}::date` : sql``}
    ${f.to ? sql`and r.measured_on <= ${f.to}::date` : sql``}`;

export async function loadTable(
  db: Db,
  dashboards: DashboardService,
  user: AuthUser,
  dataset: Dataset,
  scope: SQL,
  f: ExportFilters,
): Promise<Table> {
  if (dataset === 'dashboard') {
    const s = await dashboards.summary(user, { level: f.level, id: f.id, period: f.period });
    return {
      columns: [
        'name',
        'athletes',
        'tested',
        'testCoverage',
        'attendanceRate',
        'withStatus',
        'stalled',
        'openCases',
        'dqScore',
        'facilityIndex',
      ],
      rows: s.children.map((c) => ({ ...c })),
      athleteRows: s.childLevel === 'athlete' ? s.children.length : 0,
    };
  }
  const where = athleteWhere(scope, f);
  if (dataset === 'athletes') {
    const rows = await rowsOf<Record<string, unknown>>(
      db,
      sql`select athletes.human_id "humanId", athletes.name_en "nameEn", athletes.name_hi "nameHi",
          athletes.date_of_birth::text "dateOfBirth", athletes.sex, i.name institution, d.name district, sp.name sport,
          (select q.name from enrolments e join squads q on q.id = e.squad_id
            where e.athlete_id = athletes.id and e.status = 'active' and e.is_primary and e.deleted_at is null limit 1) squad,
          (select ps.status from progress_status ps where ps.athlete_id = athletes.id and ps.is_latest
            and ps.deleted_at is null order by ps.cycle_end desc limit 1) "progressStatus"
        from athletes
        left join institutions i on i.id = athletes.primary_institution_id
        left join districts d on d.id = i.district_id
        left join sports sp on sp.id = athletes.primary_sport_id
        where ${where}
        order by d.name, i.name, athletes.name_en`,
    );
    return {
      columns: [
        'humanId',
        'nameEn',
        'nameHi',
        'dateOfBirth',
        'sex',
        'institution',
        'district',
        'sport',
        'squad',
        'progressStatus',
      ],
      rows,
      athleteRows: rows.length,
    };
  }
  const rows = await rowsOf<Record<string, unknown> & { athleteId: string }>(
    db,
    sql`select r.athlete_id "athleteId", athletes.human_id "humanId", athletes.name_en "nameEn", tv.name_en test,
        r.test_code "testCode", r.value, r.unit, r.measured_on::text "measuredOn", r.verification, r.status "resultStatus"
      from results r
      join athletes on athletes.id = r.athlete_id
      join test_versions tv on tv.id = r.test_version_id
      where ${where} and r.deleted_at is null and not r.superseded ${resultFilter(f)}
      order by athletes.human_id, r.measured_on, r.test_code`,
  );
  return {
    columns: [
      'humanId',
      'nameEn',
      'test',
      'testCode',
      'value',
      'unit',
      'measuredOn',
      'verification',
      'resultStatus',
    ],
    rows,
    athleteRows: new Set(rows.map((r) => r.athleteId)).size,
  };
}
