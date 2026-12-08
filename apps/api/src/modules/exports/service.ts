import { and, desc, eq, sql } from 'drizzle-orm';
import { exportNeedsApproval, watermarkText } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { translate, type Lang } from '@khel/i18n';
import type { FileStorage } from '../../adapters/storage';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import { readStoredFile, storeGenerated } from '../../lib/files';
import { athleteScope } from '../../policy/scope';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { DashboardService } from '../dashboards/service';
import type { NotificationService } from '../notifications/service';
import { rowsOf } from '../talent/sql';
import { countRows, loadTable, type Dataset, type ExportFilters } from './datasets';
import { exportFile } from './files';

export interface ExportRequest {
  dataset: Dataset;
  format: 'csv' | 'xlsx';
  filters: ExportFilters;
  reason?: string;
  lang: Lang;
}

interface ExportSettings {
  approvalRows: number;
  maxRows: number;
}

/**
 * Watermarked, audited exports within the user's own scope (FR-DSH-05). Athlete-level exports above the
 * configured size wait for the Directorate; the file is made only when the requester downloads it, from
 * their scope at that moment.
 */
export class ExportService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly storage: FileStorage,
    private readonly dashboards: DashboardService,
    private readonly notifications: NotificationService,
  ) {}

  private async scope(user: AuthUser) {
    const rule = await this.policy.require(user, 'data.export');
    return athleteScope(user, rule);
  }

  private view(r: typeof s.exportRequests.$inferSelect) {
    return {
      id: r.id,
      dataset: r.dataset,
      format: r.format,
      filters: r.filters,
      rowCount: r.rowCount,
      status: r.status,
      reason: r.reason,
      decisionNote: r.decisionNote,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    };
  }

  async request(user: AuthUser, input: ExportRequest, now = new Date()) {
    const scope = await this.scope(user);
    const settings = await this.config.get<ExportSettings>('exports.settings');
    if (input.dataset === 'dashboard') await this.policy.require(user, 'dashboards.view');
    const { rows, athletes } =
      input.dataset === 'dashboard'
        ? { rows: 0, athletes: 0 }
        : await countRows(this.db, input.dataset, scope, input.filters);
    if (rows > settings.maxRows)
      throw new RuleViolationError(
        'export_too_large',
        `Exports are limited to ${settings.maxRows} rows; narrow the filters`,
        [{ path: 'filters', message: `${rows} rows` }],
      );
    const canApprove = !!(await this.policy.ruleFor(user.role, 'exports.approve'));
    const pending = exportNeedsApproval(athletes, settings.approvalRows, canApprove);
    if (pending && !input.reason?.trim())
      throw new RuleViolationError(
        'reason_required',
        `Exports of more than ${settings.approvalRows} athletes need a reason for the Directorate`,
        [{ path: 'reason', message: 'Required' }],
      );
    const [row] = await this.db
      .insert(s.exportRequests)
      .values({
        userId: user.userId,
        positionId: user.positionId,
        dataset: input.dataset,
        format: input.format,
        filters: { ...input.filters, lang: input.lang },
        rowCount: athletes,
        status: pending ? 'pending' : 'approved',
        reason: input.reason?.trim() || null,
      })
      .returning();
    if (pending) {
      const approvers = await rowsOf<{ userId: string }>(
        this.db,
        sql`select distinct p.holder_user_id "userId" from positions p
          join capability_grants g on g.role = p.role and g.capability = 'exports.approve'
          where p.is_active and p.holder_user_id is not null`,
      );
      const [me] = await rowsOf<{ name: string | null }>(
        this.db,
        sql`select display_name name from users where id = ${user.userId}`,
      );
      for (const a of approvers)
        await this.notifications.notify(
          a.userId,
          'export_pending',
          (l) => ({
            user: me?.name ?? '—',
            rows: athletes,
            dataset: translate(l, `exports.dataset.${input.dataset}`),
          }),
          {
            institutionId:
              input.filters.institutionId ?? (user.scopeLevel === 'institution' ? user.scopeId : null),
            link: '/reports?tab=approvals',
            data: { exportId: row!.id },
          },
          this.db,
          now,
        );
    }
    return this.view(row!);
  }

  async mine(user: AuthUser) {
    const rows = await this.db
      .select()
      .from(s.exportRequests)
      .where(eq(s.exportRequests.userId, user.userId))
      .orderBy(desc(s.exportRequests.createdAt))
      .limit(50);
    return rows.map((r) => this.view(r));
  }

  async pending(user: AuthUser) {
    await this.policy.require(user, 'exports.approve');
    return rowsOf<{
      id: string;
      dataset: string;
      format: string;
      filters: Record<string, unknown>;
      rowCount: number;
      reason: string | null;
      createdAt: string;
      userName: string | null;
      positionTitle: string | null;
    }>(
      this.db,
      sql`select x.id, x.dataset, x.format, x.filters, x.row_count "rowCount", x.reason, x.created_at::text "createdAt",
          u.display_name "userName", p.title "positionTitle"
        from export_requests x left join users u on u.id = x.user_id left join positions p on p.id = x.position_id
        where x.status = 'pending' order by x.created_at`,
    );
  }

  async decide(user: AuthUser, id: string, approve: boolean, note: string | undefined, now = new Date()) {
    await this.policy.require(user, 'exports.approve');
    const [row] = await this.db
      .update(s.exportRequests)
      .set({
        status: approve ? 'approved' : 'rejected',
        decidedBy: user.userId,
        decidedAt: now,
        decisionNote: note?.trim() || null,
        updatedAt: now,
      })
      .where(and(eq(s.exportRequests.id, id), eq(s.exportRequests.status, 'pending')))
      .returning();
    if (!row) throw new NotFoundError('Pending export');
    const filters = row.filters as ExportFilters;
    const [position] = await this.db
      .select({ level: s.positions.scopeLevel, id: s.positions.scopeId })
      .from(s.positions)
      .where(eq(s.positions.id, row.positionId));
    const decision = approve ? 'approved' : 'rejected';
    await this.notifications.notify(
      row.userId,
      'export_decided',
      (l) => ({
        decision: translate(l, `exports.decision.${decision}`),
        dataset: translate(l, `exports.dataset.${row.dataset}`),
        note: row.decisionNote ?? '',
      }),
      {
        institutionId: filters.institutionId ?? (position?.level === 'institution' ? position.id : null),
        link: '/reports?tab=exports',
        data: { exportId: id },
      },
      this.db,
      now,
    );
    return this.view(row);
  }

  /** The requester's file: made on first download from their current scope, then kept. */
  async download(user: AuthUser, id: string, now = new Date()) {
    const [row] = await this.db
      .select()
      .from(s.exportRequests)
      .where(and(eq(s.exportRequests.id, id), eq(s.exportRequests.userId, user.userId)));
    if (!row) throw new NotFoundError('Export');
    if (row.status === 'ready' && row.fileId) return readStoredFile(this.storage, row.fileId, this.db);
    if (row.status !== 'approved')
      throw new RuleViolationError(
        'export_not_ready',
        row.status === 'pending' ? 'This export is waiting for approval' : 'This export was not approved',
        [{ path: 'id', message: row.status }],
      );
    const scope = await this.scope(user);
    const { lang, ...filters } = row.filters as ExportFilters & { lang?: Lang };
    const table = await loadTable(this.db, this.dashboards, user, row.dataset as Dataset, scope, filters);
    const settings = await this.config.get<ExportSettings>('exports.settings');
    const canApprove = !!(await this.policy.ruleFor(user.role, 'exports.approve'));
    if (table.rows.length > settings.maxRows)
      throw new RuleViolationError(
        'export_too_large',
        `Exports are limited to ${settings.maxRows} rows; narrow the filters`,
      );
    // Recheck automatic approvals against today's policy. A Directorate decision covers the approved cohort size.
    if (
      (!row.decidedBy || row.rowCount < table.athleteRows) &&
      exportNeedsApproval(table.athleteRows, settings.approvalRows, canApprove)
    )
      throw new RuleViolationError(
        'export_grew',
        'This export now requires Directorate approval; request it again',
        [{ path: 'id', message: `${table.athleteRows} athletes` }],
      );
    const [u] = await rowsOf<{ name: string | null; title: string | null }>(
      this.db,
      sql`select u.display_name name, p.title from users u left join positions p on p.id = ${user.positionId}
        where u.id = ${user.userId}`,
    );
    const watermark = watermarkText({
      userName: u?.name ?? 'user',
      positionTitle: u?.title ?? user.role,
      at: now.toISOString(),
      exportId: row.id,
    });
    const file = await exportFile(
      table,
      row.format,
      watermark,
      lang ?? 'en',
      `${row.dataset}-${now.toISOString().slice(0, 10)}`,
    );
    const fileId = await storeGenerated(this.storage, user.userId, 'export', file, this.db);
    await this.db
      .update(s.exportRequests)
      .set({ status: 'ready', fileId, updatedAt: now })
      .where(eq(s.exportRequests.id, id));
    return file;
  }
}
