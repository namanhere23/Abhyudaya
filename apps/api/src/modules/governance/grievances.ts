import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { addDays, istToday } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { NotificationService } from '../notifications/service';
import { resolveOwner } from '../alerts/routing';
import { istDate, rowsOf } from '../talent/sql';

export interface GrievanceSettings {
  /** Acknowledgement numbers read `<prefix>-<YYYYMMDD>-<NNNN>`. */
  ackPrefix: string;
  /** Who handles a grievance: the first role on this list that someone holds for the subject's place. */
  routing: string[];
}

export interface GrievanceInput {
  category: string;
  description: string;
  athleteId?: string | undefined;
}

type Row = typeof s.grievances.$inferSelect;
const DAY = 86_400_000;
const UNIQUE_VIOLATION = '23505';

/**
 * Grievances (FR-ADM-07): an acknowledgement number at once, a named handler from the subject's district,
 * a deadline from config, and messages to the submitter on receipt and resolution.
 */
export class GrievanceService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async submit(user: AuthUser, input: GrievanceInput) {
    await this.policy.require(user, 'grievances.submit');
    if (input.athleteId) await this.policy.assertAthlete(user, 'grievances.submit', input.athleteId);
    const [category] = await this.db
      .select({ code: s.reasonCodes.code })
      .from(s.reasonCodes)
      .where(
        and(
          eq(s.reasonCodes.category, 'grievance_category'),
          eq(s.reasonCodes.code, input.category),
          eq(s.reasonCodes.active, true),
        ),
      );
    if (!category)
      throw new RuleViolationError('unknown_category', 'Choose a grievance category from the list');

    for (let attempt = 0; ; attempt++) {
      try {
        return await this.db.transaction((tx) => this.create(tx, user, input));
      } catch (e) {
        if (attempt < 3 && (e as { cause?: { code?: string } }).cause?.code === UNIQUE_VIOLATION) continue;
        if (attempt < 3 && (e as { code?: string }).code === UNIQUE_VIOLATION) continue;
        throw e;
      }
    }
  }

  private async create(tx: DbOrTx, user: AuthUser, input: GrievanceInput) {
    const now = this.now();
    const settings = await this.config.get<GrievanceSettings>('grievances.settings', tx);
    const days = await this.config.get<number>('privacy.grievance_deadline_days', tx);
    const place = await this.place(tx, user, input.athleteId ?? null);
    const [me] = await tx
      .select({ name: s.users.displayName, phone: s.users.phone })
      .from(s.users)
      .where(eq(s.users.id, user.userId));
    const today = istToday(now);
    const [{ n }] = (await rowsOf<{ n: number }>(
      tx,
      sql`select count(*)::int n from grievances where ack_number like ${`${settings.ackPrefix}-${today.replaceAll('-', '')}-%`}`,
    )) as [{ n: number }];
    const ackNumber = `${settings.ackPrefix}-${today.replaceAll('-', '')}-${String(n + 1).padStart(4, '0')}`;
    const owner = await resolveOwner(
      tx,
      settings.routing[0]!,
      { athleteId: input.athleteId ?? null, ...place },
      settings.routing,
    );
    const dueAt = addDays(now, days);
    const [row] = await tx
      .insert(s.grievances)
      .values({
        ackNumber,
        submittedByUserId: user.userId,
        submitterName: me?.name ?? '',
        submitterPhone: me?.phone ?? null,
        category: input.category,
        description: input.description,
        subjectType: input.athleteId ? 'athlete' : null,
        subjectId: input.athleteId ?? null,
        institutionId: place.institutionId,
        districtId: place.districtId,
        handlerUserId: owner?.userId ?? null,
        dueAt,
      })
      .returning();
    const due = istDate(dueAt);
    await this.notifications.notify(
      user.userId,
      'grievance_received',
      { ack: ackNumber, due },
      {
        institutionId: place.institutionId,
        link: input.athleteId ? `/portal/grievances?athlete=${input.athleteId}` : '/portal/grievances',
      },
      tx,
      now,
    );
    if (owner)
      await this.notifications.notify(
        owner.userId,
        'grievance_new',
        { ack: ackNumber, due },
        { institutionId: place.institutionId, link: '/grievances' },
        tx,
        now,
      );
    return this.view(row!, now);
  }

  /** Handlers see grievances in their scope; anyone else sees the grievances they submitted. */
  async list(user: AuthUser, q: { status?: 'open' | 'resolved' | undefined }) {
    const handles = await this.policy.ruleFor(user.role, 'grievances.handle');
    const where: SQL[] = [];
    if (handles) where.push(await this.scope(user));
    else {
      await this.policy.require(user, 'grievances.submit');
      where.push(eq(s.grievances.submittedByUserId, user.userId));
    }
    if (q.status) where.push(eq(s.grievances.status, q.status));
    const rows = await this.db
      .select()
      .from(s.grievances)
      .where(and(...where))
      .orderBy(desc(s.grievances.createdAt))
      .limit(500);
    const now = this.now();
    const names = await this.handlerNames(rows.map((r) => r.handlerUserId));
    return rows.map((r) => ({ ...this.view(r, now), handlerName: names.get(r.handlerUserId ?? '') ?? null }));
  }

  async resolve(user: AuthUser, id: string, resolution: string) {
    await this.policy.require(user, 'grievances.handle');
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(s.grievances)
        .where(and(eq(s.grievances.id, id), await this.scope(user)));
      if (!row) throw new NotFoundError('Grievance');
      if (row.status === 'resolved')
        throw new RuleViolationError('already_resolved', 'This grievance is closed');
      const now = this.now();
      const [done] = await tx
        .update(s.grievances)
        .set({ status: 'resolved', resolution, resolvedAt: now, handlerUserId: user.userId, updatedAt: now })
        .where(eq(s.grievances.id, id))
        .returning();
      if (row.submittedByUserId)
        await this.notifications.notify(
          row.submittedByUserId,
          'grievance_resolved',
          { ack: row.ackNumber },
          {
            institutionId: row.institutionId,
            link:
              row.subjectType === 'athlete' && row.subjectId
                ? `/portal/grievances?status=resolved&athlete=${row.subjectId}`
                : '/portal/grievances?status=resolved',
          },
          tx,
          now,
        );
      return this.view(done!, now);
    });
  }

  /* ---------------------------------- helpers ---------------------------------- */

  private view(r: Row, now: Date) {
    const open = r.status !== 'resolved';
    return {
      id: r.id,
      ackNumber: r.ackNumber,
      category: r.category,
      description: r.description,
      submitterName: r.submitterName,
      subjectType: r.subjectType,
      subjectId: r.subjectId,
      status: r.status,
      dueAt: r.dueAt,
      daysLeft: open ? Math.ceil((r.dueAt.getTime() - now.getTime()) / DAY) : null,
      overdue: open && r.dueAt < now,
      resolution: r.resolution,
      resolvedAt: r.resolvedAt,
      createdAt: r.createdAt,
    };
  }

  private async scope(user: AuthUser): Promise<SQL> {
    if (user.scopeLevel === 'state') return sql`true`;
    if (user.scopeLevel === 'district') return eq(s.grievances.districtId, user.scopeId!);
    if (user.scopeLevel === 'division')
      return sql`${s.grievances.districtId} in (select id from districts where division_id = ${user.scopeId})`;
    if (user.scopeLevel === 'institution') return eq(s.grievances.institutionId, user.scopeId!);
    return eq(s.grievances.handlerUserId, user.userId);
  }

  /** Where a grievance belongs: the athlete's institution, else the submitter's own post. */
  private async place(tx: DbOrTx, user: AuthUser, athleteId: string | null) {
    if (athleteId) {
      const [p] = await tx
        .select({ institutionId: s.athletes.primaryInstitutionId, districtId: s.institutions.districtId })
        .from(s.athletes)
        .leftJoin(s.institutions, eq(s.institutions.id, s.athletes.primaryInstitutionId))
        .where(eq(s.athletes.id, athleteId));
      return { institutionId: p?.institutionId ?? null, districtId: p?.districtId ?? null };
    }
    if (user.scopeLevel === 'institution' && user.scopeId) {
      const [i] = await tx
        .select({ districtId: s.institutions.districtId })
        .from(s.institutions)
        .where(eq(s.institutions.id, user.scopeId));
      return { institutionId: user.scopeId, districtId: i?.districtId ?? null };
    }
    if (user.scopeLevel === 'district') return { institutionId: null, districtId: user.scopeId };
    // An athlete's own place, or the first linked child's for a guardian, or a coach's institution.
    const [c] = await rowsOf<{ institutionId: string | null; districtId: string | null }>(
      tx,
      sql`select x.institution_id "institutionId", i.district_id "districtId" from (
          select primary_institution_id institution_id, 1 o from athletes where user_id = ${user.userId}
          union all select a.primary_institution_id, 2 from guardians g join athletes a on a.id = g.athlete_id
            where g.user_id = ${user.userId} and g.deleted_at is null
          union all select primary_institution_id, 3 from coaches where user_id = ${user.userId}
        ) x left join institutions i on i.id = x.institution_id order by x.o limit 1`,
    );
    return { institutionId: c?.institutionId ?? null, districtId: c?.districtId ?? null };
  }

  private async handlerNames(ids: (string | null)[]) {
    const wanted = [...new Set(ids.filter((i): i is string => !!i))];
    if (!wanted.length) return new Map<string, string>();
    const rows = await rowsOf<{ id: string; name: string }>(
      this.db,
      sql`select id, display_name name from users where id in (${sql.join(
        wanted.map((w) => sql`${w}`),
        sql`, `,
      )})`,
    );
    return new Map(rows.map((r) => [r.id, r.name]));
  }
}
