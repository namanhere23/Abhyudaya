import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { dueStatus, istToday, type DueState } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { ConfigService } from '../config/service';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

const a = s.athletes;

/**
 * Who is due for the core battery (FR-ASM-09). The last assessment is the latest valid result of a test in
 * any active battery, leaving out growth measurements (height and weight are taken more often). The interval
 * comes from config `assessment.interval_days` and the alert threshold from the `assessment_overdue` rule,
 * so this list and the alert the alerts module raises agree.
 */
export class AssessmentSchedules {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  async due(
    user: AuthUser,
    q: { institutionId?: string; squadId?: string; state?: DueState | 'alert' },
    today = istToday(),
  ) {
    const conds: SQL[] = [
      eq(a.status, 'active'),
      sql`${a.deletedAt} is null`,
      await this.policy.athleteFilter(user, 'results.view'),
    ];
    if (q.institutionId) conds.push(eq(a.primaryInstitutionId, q.institutionId));
    if (q.squadId)
      conds.push(sql`${a.id} in (select e.athlete_id from enrolments e where e.squad_id = ${q.squadId}
        and e.status = 'active' and e.deleted_at is null)`);
    const last = sql<string | null>`(select max(r.measured_on)::text from results r
      join test_versions tv on tv.id = r.test_version_id
      where r.athlete_id = ${a.id} and r.status = 'valid' and not r.superseded and not tv.is_growth
        and r.test_code in (select bt.test_code from battery_tests bt join batteries b on b.id = bt.battery_id
          where b.active))`;
    const [rows, interval, alertDays] = await Promise.all([
      this.db
        .select({
          id: a.id,
          humanId: a.humanId,
          nameEn: a.nameEn,
          nameHi: a.nameHi,
          institutionId: a.primaryInstitutionId,
          institutionName: s.institutions.name,
          lastAssessedOn: last,
        })
        .from(a)
        .leftJoin(s.institutions, eq(s.institutions.id, a.primaryInstitutionId))
        .where(and(...conds))
        .orderBy(asc(a.nameEn))
        .limit(5000),
      this.config.get<{ min: number; max: number }>('assessment.interval_days'),
      this.overdueAlertDays(),
    ]);
    const all = rows.map((r) => ({
      ...r,
      ...dueStatus(r.lastAssessedOn, today, interval, alertDays ?? Infinity),
    }));
    const counts = { never: 0, not_due: 0, due: 0, overdue: 0, alert: 0 };
    for (const r of all) {
      counts[r.state] += 1;
      if (r.alert) counts.alert += 1;
    }
    const shown = q.state
      ? all.filter((r) => (q.state === 'alert' ? r.alert : r.state === q.state))
      : all.filter((r) => r.state !== 'not_due');
    // Longest wait first: never assessed, then most days since the last assessment.
    shown.sort((x, y) => (y.daysSince ?? Infinity) - (x.daysSince ?? Infinity));
    return { today, interval, alertDays, counts, athletes: shown };
  }

  private async overdueAlertDays(): Promise<number | null> {
    const [r] = await this.db
      .select({ params: s.alertRules.params, enabled: s.alertRules.enabled })
      .from(s.alertRules)
      .where(eq(s.alertRules.type, 'assessment_overdue'));
    if (!r?.enabled) return null;
    const { days } = r.params as Record<string, unknown>;
    return typeof days === 'number' ? days : null;
  }
}
