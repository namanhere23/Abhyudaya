import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { addDays, type Role } from '@khel/core';
import { translate, type Lang } from '@khel/i18n';
import { schema as s, type Db } from '@khel/db';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { NotificationService } from '../notifications/service';
import { istDate } from '../talent/sql';

export const DPR_KINDS = ['access', 'correction', 'erasure', 'nomination'] as const;
export type DprKind = (typeof DPR_KINDS)[number];
export const DPR_OUTCOMES = ['completed', 'refused'] as const;

const DAY = 86_400_000;
const kindName = (l: Lang, kind: DprKind) => translate(l, `privacy.kind.${kind}`);
type Row = typeof s.dprRequests.$inferSelect;

/**
 * Data-principal requests under the DPDP Act (FR-ADM-05) and profile corrections (FR-REG-10): an athlete
 * or guardian files one for an athlete they may see; the deadline per kind comes from config; handlers
 * close it with an outcome and a response the requester is told of.
 */
export class DprService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(user: AuthUser, input: { kind: DprKind; athleteId: string; details: string }) {
    await this.policy.assertAthlete(user, 'portal.view', input.athleteId);
    const now = this.now();
    return this.db.transaction(async (tx) => {
      const days = await this.config.get<Record<DprKind, number>>('privacy.dpr_deadline_days', tx);
      const routing = await this.config.get<string[]>('privacy.dpr_routing', tx);
      const [me] = await tx
        .select({ name: s.users.displayName })
        .from(s.users)
        .where(eq(s.users.id, user.userId));
      const dueAt = addDays(now, days[input.kind]);
      const [row] = await tx
        .insert(s.dprRequests)
        .values({
          kind: input.kind,
          athleteId: input.athleteId,
          requestedByUserId: user.userId,
          requesterName: me?.name ?? '',
          details: input.details,
          dueAt,
        })
        .returning();
      const due = istDate(dueAt);
      const ref = row!.id.slice(-8).toUpperCase();
      await this.notifications.notify(
        user.userId,
        'dpr_received',
        (l) => ({ ref, kind: kindName(l, input.kind), due }),
        { athleteId: input.athleteId, link: `/portal/requests?athlete=${input.athleteId}` },
        tx,
        now,
      );
      // Every holder of the first routing role that is filled (state-level privacy handlers).
      const holders = await tx
        .select({ userId: s.positions.holderUserId, role: s.positions.role })
        .from(s.positions)
        .where(
          and(
            inArray(s.positions.role, routing as Role[]),
            eq(s.positions.isActive, true),
            sql`${s.positions.holderUserId} is not null`,
          ),
        )
        .orderBy(asc(s.positions.title));
      const role = routing.find((r) => holders.some((h) => h.role === r));
      for (const h of holders.filter((x) => x.role === role))
        await this.notifications.notify(
          h.userId!,
          'dpr_new',
          (l) => ({ ref, kind: kindName(l, input.kind), due }),
          { link: '/privacy', athleteId: input.athleteId },
          tx,
          now,
        );
      return this.view(row!, now);
    });
  }

  /** Handlers see every request; anyone else sees the requests they filed. */
  async list(user: AuthUser, q: { status?: 'open' | 'closed' | undefined; kind?: DprKind | undefined }) {
    const handles = await this.policy.ruleFor(user.role, 'dpr.handle');
    const where: SQL[] = [];
    if (!handles) {
      await this.policy.require(user, 'portal.view');
      where.push(eq(s.dprRequests.requestedByUserId, user.userId));
    }
    if (q.status === 'open') where.push(eq(s.dprRequests.status, 'open'));
    if (q.status === 'closed') where.push(sql`${s.dprRequests.status} <> 'open'`);
    if (q.kind) where.push(eq(s.dprRequests.kind, q.kind));
    const rows = await this.db
      .select({
        r: s.dprRequests,
        athleteName: s.athletes.nameEn,
        athleteNameHi: s.athletes.nameHi,
        humanId: s.athletes.humanId,
      })
      .from(s.dprRequests)
      .leftJoin(s.athletes, eq(s.athletes.id, s.dprRequests.athleteId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(
        sql`${s.dprRequests.status} <> 'open'`,
        asc(s.dprRequests.dueAt),
        desc(s.dprRequests.createdAt),
      )
      .limit(500);
    const now = this.now();
    return rows.map((x) => ({
      ...this.view(x.r, now),
      athlete: x.humanId ? { humanId: x.humanId, nameEn: x.athleteName!, nameHi: x.athleteNameHi } : null,
    }));
  }

  async close(
    user: AuthUser,
    id: string,
    input: { outcome: (typeof DPR_OUTCOMES)[number]; response: string },
  ) {
    await this.policy.require(user, 'dpr.handle');
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(s.dprRequests).where(eq(s.dprRequests.id, id));
      if (!row) throw new NotFoundError('Request');
      if (row.status !== 'open') throw new RuleViolationError('already_closed', 'This request is closed');
      const now = this.now();
      const [done] = await tx
        .update(s.dprRequests)
        .set({
          status: input.outcome,
          closedAt: now,
          response: input.response,
          handledBy: user.userId,
          updatedAt: now,
        })
        .where(eq(s.dprRequests.id, id))
        .returning();
      if (row.requestedByUserId)
        await this.notifications.notify(
          row.requestedByUserId,
          input.outcome === 'completed' ? 'dpr_completed' : 'dpr_refused',
          (l) => ({ ref: row.id.slice(-8).toUpperCase(), kind: kindName(l, row.kind as DprKind) }),
          {
            athleteId: row.athleteId,
            link: row.athleteId ? `/portal/requests?athlete=${row.athleteId}` : '/portal/requests',
          },
          tx,
          now,
        );
      return this.view(done!, now);
    });
  }

  /** The consent registry (FR-REG-08): every consent record in scope with its purposes and withdrawals. */
  async consents(
    user: AuthUser,
    q: { purpose?: string | undefined; withdrawn?: boolean | undefined; limit: number },
  ) {
    const scope = await this.policy.athleteFilter(user, 'consent.manage');
    const where: SQL[] = [scope, isNull(s.consents.deletedAt)];
    if (q.purpose) where.push(sql`${s.consents.purposes} ? ${q.purpose}`);
    if (q.withdrawn === true) where.push(sql`${s.consents.withdrawnAt} is not null`);
    if (q.withdrawn === false) where.push(sql`${s.consents.withdrawnAt} is null`);
    return this.db
      .select({
        id: s.consents.id,
        athleteId: s.consents.athleteId,
        humanId: s.athletes.humanId,
        nameEn: s.athletes.nameEn,
        nameHi: s.athletes.nameHi,
        noticeVersion: s.consents.noticeVersion,
        purposes: s.consents.purposes,
        withdrawnPurposes: s.consents.withdrawnPurposes,
        method: s.consents.method,
        givenAt: s.consents.givenAt,
        withdrawnAt: s.consents.withdrawnAt,
        guardianName: s.guardians.name,
      })
      .from(s.consents)
      .innerJoin(s.athletes, eq(s.athletes.id, s.consents.athleteId))
      .leftJoin(s.guardians, eq(s.guardians.id, s.consents.guardianId))
      .where(and(...where))
      .orderBy(desc(s.consents.givenAt))
      .limit(q.limit);
  }

  private view(r: Row, now: Date) {
    const open = r.status === 'open';
    return {
      id: r.id,
      ref: r.id.slice(-8).toUpperCase(),
      kind: r.kind as DprKind,
      athleteId: r.athleteId,
      requesterName: r.requesterName,
      details: r.details,
      status: r.status as 'open' | (typeof DPR_OUTCOMES)[number],
      dueAt: r.dueAt,
      daysLeft: open ? Math.ceil((r.dueAt.getTime() - now.getTime()) / DAY) : null,
      overdue: open && r.dueAt < now,
      response: r.response,
      closedAt: r.closedAt,
      createdAt: r.createdAt,
    };
  }
}
