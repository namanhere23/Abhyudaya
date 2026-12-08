import { sql, type SQL } from 'drizzle-orm';
import { schema as s, type Db } from '@khel/db';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { NotificationService } from '../notifications/service';
import { rowsOf } from '../talent/sql';

export const DQ_ACTIONS = ['verified', 'corrected', 'dismissed', 'retest_requested'] as const;
export type DqAction = (typeof DQ_ACTIONS)[number];

export interface IssueQuery {
  status?: 'open' | 'resolved' | 'dismissed';
  kind?: string;
  severity?: 'low' | 'medium' | 'high';
  institutionId?: string;
  limit: number;
  offset: number;
}

/**
 * What each workbench action does to an issue. A value confirmed as real stays closed even if the next run
 * finds it again (like a dismissal); a corrected one reopens if the problem comes back; a retest keeps it open.
 */
const OUTCOME: Record<DqAction, 'open' | 'resolved' | 'dismissed'> = {
  verified: 'dismissed',
  dismissed: 'dismissed',
  corrected: 'resolved',
  retest_requested: 'open',
};

/** The data-quality workbench (PRD S12, FR-ANL-05): issues in scope, actions with notes, and scores. */
export class DataQualityService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly notifications: NotificationService,
  ) {}

  /** Issues whose institution is in scope; issues with no institution only for state-level users. */
  private async scope(user: AuthUser): Promise<SQL> {
    const filter = await this.policy.institutionFilter(user, 'dq.workbench');
    const orphan = user.scopeLevel === 'state' ? sql`q.institution_id is null` : sql`false`;
    return sql`(q.institution_id in (select ${s.institutions.id} from ${s.institutions} where ${filter}) or ${orphan})`;
  }

  async issues(user: AuthUser, q: IssueQuery) {
    const scope = await this.scope(user);
    const where = sql.join(
      [
        scope,
        q.status ? sql`q.status = ${q.status}` : undefined,
        q.kind ? sql`q.kind = ${q.kind}` : undefined,
        q.severity ? sql`q.severity = ${q.severity}` : undefined,
        q.institutionId ? sql`q.institution_id = ${q.institutionId}` : undefined,
      ].filter((x): x is SQL => !!x),
      sql` and `,
    );
    const [items, counts] = await Promise.all([
      rowsOf<{
        id: string;
        kind: string;
        severity: string;
        status: string;
        institutionId: string | null;
        institutionName: string | null;
        districtName: string | null;
        subjectType: string;
        subjectId: string | null;
        athleteId: string | null;
        athleteName: string | null;
        details: Record<string, unknown>;
        resolution: string | null;
        resolutionNote: string | null;
        resolvedAt: string | null;
        updatedAt: string;
      }>(
        this.db,
        sql`select q.id, q.kind, q.severity, q.status, q.institution_id "institutionId", i.name "institutionName",
            d.name "districtName", q.subject_type "subjectType", q.subject_id "subjectId",
            a.id "athleteId", a.name_en "athleteName", q.details, q.resolution, q.resolution_note "resolutionNote",
            q.resolved_at::text "resolvedAt", q.updated_at::text "updatedAt"
          from dq_issues q
          left join institutions i on i.id = q.institution_id
          left join districts d on d.id = i.district_id
          left join athletes a on a.id = case when q.details->>'athleteId' ~ '^[0-9a-f-]{36}$'
            then (q.details->>'athleteId')::uuid end
          where ${where}
          order by case q.severity when 'high' then 0 when 'medium' then 1 else 2 end, q.updated_at desc
          limit ${q.limit} offset ${q.offset}`,
      ),
      rowsOf<{ status: string; kind: string; n: number }>(
        this.db,
        sql`select q.status, q.kind, count(*)::int n from dq_issues q where ${scope} group by q.status, q.kind`,
      ),
    ]);
    const total = counts
      .filter((c) => (!q.status || c.status === q.status) && (!q.kind || c.kind === q.kind))
      .reduce((a, c) => a + c.n, 0);
    return { items, counts, total: q.severity || q.institutionId ? null : total };
  }

  async act(user: AuthUser, id: string, action: DqAction, note: string, now = new Date()) {
    const scope = await this.scope(user);
    return this.db.transaction(async (tx) => {
      const [issue] = await rowsOf<{
        id: string;
        kind: string;
        status: string;
        institutionId: string | null;
      }>(
        tx,
        sql`select q.id, q.kind, q.status, q.institution_id "institutionId" from dq_issues q
          where q.id = ${id} and ${scope} for update`,
      );
      if (!issue) throw new NotFoundError('Data-quality issue');
      if (issue.status !== 'open')
        throw new RuleViolationError('issue_closed', 'This issue is already closed', [
          { path: 'action', message: `Status is ${issue.status}` },
        ]);
      const status = OUTCOME[action];
      await tx.execute(sql`update dq_issues set status = ${status}, resolution = ${action},
          resolution_note = ${note}, resolved_by = ${user.userId},
          resolved_at = ${status === 'open' ? null : now}, updated_at = ${now}
        where id = ${id}`);
      let notified = 0;
      if (action === 'retest_requested' && issue.institutionId) {
        const heads = await rowsOf<{ userId: string }>(
          tx,
          sql`select distinct p.holder_user_id "userId" from positions p
            where p.role = 'institution_head' and p.is_active and p.scope_level = 'institution'
              and p.scope_id = ${issue.institutionId} and p.holder_user_id is not null`,
        );
        for (const h of heads) {
          const sent = await this.notifications.notify(
            h.userId,
            'dq_retest',
            () => ({ note }),
            {
              institutionId: issue.institutionId,
              link: '/data-quality',
              data: { issueId: id, kind: issue.kind },
            },
            tx,
            now,
          );
          if (sent) notified++;
        }
      }
      return { id, status, resolution: action, notified };
    });
  }

  /** Latest score per institution in scope with its components, and each one's recent history. */
  async scores(user: AuthUser, q: { institutionId?: string; history: number }) {
    const filter = await this.policy.institutionFilter(user, 'dq.workbench');
    const rows = await rowsOf<{
      institutionId: string;
      name: string;
      districtName: string;
      periodEnd: string;
      score: number;
      components: Record<string, number>;
      rk: number;
    }>(
      this.db,
      sql`select * from (
          select ds.institution_id "institutionId", i.name, d.name "districtName", ds.period_end::text "periodEnd",
            ds.score, ds.components,
            row_number() over (partition by ds.institution_id order by ds.period_end desc)::int rk
          from dq_scores ds
          join institutions i on i.id = ds.institution_id
          join districts d on d.id = i.district_id
          where ds.institution_id in (select ${s.institutions.id} from ${s.institutions} where ${filter})
            ${q.institutionId ? sql`and ds.institution_id = ${q.institutionId}` : sql``}) x
        where rk <= ${q.history}
        order by name, "periodEnd"`,
    );
    const by = new Map<string, typeof rows>();
    for (const r of rows) by.set(r.institutionId, [...(by.get(r.institutionId) ?? []), r]);
    const institutions = [...by.values()].map((xs) => {
      const last = xs.at(-1)!;
      return {
        institutionId: last.institutionId,
        name: last.name,
        districtName: last.districtName,
        score: last.score,
        periodEnd: last.periodEnd,
        components: last.components,
        history: xs.map((x) => ({ periodEnd: x.periodEnd, score: x.score })),
      };
    });
    institutions.sort((a, b) => a.score - b.score);
    const mean = institutions.length
      ? institutions.reduce((a, i) => a + i.score, 0) / institutions.length
      : null;
    return { mean, institutions };
  }
}
