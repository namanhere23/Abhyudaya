import { and, eq, inArray, lte, ne, sql } from 'drizzle-orm';
import { addDays, nextEscalationRole, type NominationInput, type ReviewActionInput } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { asDate, istDate, rowsOf } from './sql';
import { translate } from '@khel/i18n';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { resolveOwner, type Subject } from '../alerts/routing';
import type { ConfigService } from '../config/service';
import type { NotificationService } from '../notifications/service';

const REVIEWER = 'district_officer';

/**
 * Coach nominations (FR-TAL-02) and district review actions (FR-TAL-03). A nomination goes to the district
 * officer, who must acknowledge it within `talent.nomination_ack_days`; otherwise it escalates up the ladder.
 * A review action (monitor, invite to trials, not now) acknowledges the athlete's open nominations.
 */
export class Nominations {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
  ) {}

  private async subject(
    ex: DbOrTx,
    athleteId: string,
  ): Promise<Subject & { nameEn: string; nameHi: string }> {
    const [r] = await rowsOf<Subject & { nameEn: string; nameHi: string | null }>(
      ex,
      sql`select a.id "athleteId", a.primary_institution_id "institutionId", i.district_id "districtId",
            a.name_en "nameEn", a.name_hi "nameHi"
          from athletes a left join institutions i on i.id = a.primary_institution_id where a.id = ${athleteId}`,
    );
    if (!r) throw new NotFoundError('Athlete');
    return { ...r, nameHi: r.nameHi ?? r.nameEn };
  }

  async create(user: AuthUser, input: NominationInput, tx: DbOrTx, now = new Date()) {
    await this.policy.assertAthlete(user, 'talent.nominate', input.athleteId, tx);
    const [open] = await tx
      .select({ id: s.nominations.id })
      .from(s.nominations)
      .where(and(eq(s.nominations.athleteId, input.athleteId), ne(s.nominations.status, 'acknowledged')));
    if (open)
      throw new RuleViolationError(
        'already_nominated',
        'This athlete already has a nomination waiting for review',
      );
    if (input.evidence?.resultIds?.length) {
      const found = await tx
        .select({ id: s.results.id })
        .from(s.results)
        .where(
          and(inArray(s.results.id, input.evidence.resultIds), eq(s.results.athleteId, input.athleteId)),
        );
      if (found.length !== input.evidence.resultIds.length)
        throw new RuleViolationError(
          'not_this_athlete',
          'Evidence must be results of the nominated athlete',
          [{ path: 'evidence.resultIds', message: 'Another athlete' }],
        );
    }
    const days = await this.config.getNumber('talent.nomination_ack_days', tx);
    const dueAt = addDays(now, days);
    const [row] = await tx
      .insert(s.nominations)
      .values({
        athleteId: input.athleteId,
        nominatedBy: user.userId,
        reason: input.reason,
        evidence: input.evidence ?? {},
        dueAt,
      })
      .returning({ id: s.nominations.id, status: s.nominations.status, dueAt: s.nominations.dueAt });
    const sub = await this.subject(tx, input.athleteId);
    const ladder = await this.config.get<string[]>('alerts.escalation_ladder', tx);
    const owner = await resolveOwner(tx, REVIEWER, sub, ladder);
    if (owner)
      await this.notifications.notify(
        owner.userId,
        'nomination_new',
        (l) => ({ subject: l === 'hi' ? sub.nameHi : sub.nameEn, deadline: istDate(dueAt) }),
        {
          institutionId: sub.institutionId,
          link: `/talent/athletes/${input.athleteId}`,
          data: { nominationId: row!.id },
        },
        tx,
        now,
      );
    return row!;
  }

  async list(user: AuthUser, q: { status?: 'open' | 'pending' | 'acknowledged' | 'escalated' }) {
    const scope = await this.policy.athleteFilter(user, 'talent.nominate');
    const status =
      q.status === 'open'
        ? sql`n.status <> 'acknowledged'`
        : q.status
          ? sql`n.status = ${q.status}`
          : sql`true`;
    const rows = await rowsOf<{
      id: string;
      athleteId: string;
      humanId: string;
      nameEn: string;
      nameHi: string | null;
      institutionName: string | null;
      reason: string;
      status: 'pending' | 'acknowledged' | 'escalated';
      byName: string | null;
      createdAt: Date;
      dueAt: Date;
      acknowledgedAt: Date | null;
      overdue: boolean;
    }>(
      this.db,
      sql`select n.id, n.athlete_id "athleteId", a.human_id "humanId", a.name_en "nameEn", a.name_hi "nameHi",
            i.name "institutionName", n.reason, n.status, u.display_name "byName", n.created_at "createdAt",
            n.due_at "dueAt", n.acknowledged_at "acknowledgedAt", (n.status <> 'acknowledged' and n.due_at <= now()) overdue
          from nominations n join athletes a on a.id = n.athlete_id
          left join institutions i on i.id = a.primary_institution_id
          left join users u on u.id = n.nominated_by
          where ${status} and a.id in (select ${s.athletes.id} from ${s.athletes} where ${scope})
          order by n.due_at`,
    );
    return rows.map((r) => ({
      ...r,
      createdAt: asDate(r.createdAt),
      dueAt: asDate(r.dueAt),
      acknowledgedAt: asDate(r.acknowledgedAt),
    }));
  }

  /** A review action; it closes the athlete's open nominations as acknowledged. */
  async review(user: AuthUser, athleteId: string, input: ReviewActionInput, tx: DbOrTx, now = new Date()) {
    await this.policy.assertAthlete(user, 'talent.review', athleteId, tx);
    const [row] = await tx
      .insert(s.watchlistActions)
      .values({ athleteId, action: input.action, reason: input.reason, byUserId: user.userId })
      .returning({
        id: s.watchlistActions.id,
        action: s.watchlistActions.action,
        createdAt: s.watchlistActions.createdAt,
      });
    const acknowledged = await tx
      .update(s.nominations)
      .set({ status: 'acknowledged', acknowledgedBy: user.userId, acknowledgedAt: now, updatedAt: now })
      .where(and(eq(s.nominations.athleteId, athleteId), ne(s.nominations.status, 'acknowledged')))
      .returning({ id: s.nominations.id, nominatedBy: s.nominations.nominatedBy });
    const sub = await this.subject(tx, athleteId);
    for (const n of acknowledged)
      await this.notifications.notify(
        n.nominatedBy,
        'nomination_reviewed',
        (l) => ({
          subject: l === 'hi' ? sub.nameHi : sub.nameEn,
          action: translate(l, `talent.action.${input.action}`),
        }),
        {
          institutionId: sub.institutionId,
          link: `/talent/athletes/${athleteId}`,
          data: { nominationId: n.id },
        },
        tx,
        now,
      );
    return { ...row!, acknowledged: acknowledged.length };
  }

  /** Acknowledges a nomination without a review action yet ("seen, reviewing at the monthly meeting"). */
  async acknowledge(user: AuthUser, id: string, tx: DbOrTx, now = new Date()) {
    const [n] = await tx.select().from(s.nominations).where(eq(s.nominations.id, id));
    if (!n) throw new NotFoundError('Nomination');
    await this.policy.assertAthlete(user, 'talent.review', n.athleteId, tx);
    if (n.status === 'acknowledged') return { id, status: n.status };
    const [saved] = await tx
      .update(s.nominations)
      .set({ status: 'acknowledged', acknowledgedBy: user.userId, acknowledgedAt: now, updatedAt: now })
      .where(eq(s.nominations.id, id))
      .returning({ id: s.nominations.id, status: s.nominations.status });
    return saved!;
  }

  /**
   * Escalation (FR-TAL-02): a nomination not acknowledged by its due date goes to the next role on the ladder
   * above the district officer, with a fresh deadline; both are told.
   */
  async escalate(now = new Date()): Promise<number> {
    const due = await this.db
      .select()
      .from(s.nominations)
      .where(and(ne(s.nominations.status, 'acknowledged'), lte(s.nominations.dueAt, now)));
    if (!due.length) return 0;
    const ladder = await this.config.get<string[]>('alerts.escalation_ladder');
    const days = await this.config.getNumber('talent.nomination_ack_days');
    let escalated = 0;
    for (const n of due)
      await this.db.transaction(async (tx) => {
        const sub = await this.subject(tx, n.athleteId);
        const level =
          n.status === 'escalated' ? ((n.evidence as { escalationLevel?: number }).escalationLevel ?? 1) : 0;
        let role: string | null = REVIEWER;
        for (let i = 0; i <= level && role; i++) role = nextEscalationRole(ladder, role);
        const owner = role ? await resolveOwner(tx, role, sub, ladder) : null;
        const deadline = addDays(now, days);
        await tx
          .update(s.nominations)
          .set({
            status: 'escalated',
            dueAt: deadline,
            evidence: { ...n.evidence, escalationLevel: level + 1, escalatedTo: owner?.role ?? null },
            updatedAt: now,
          })
          .where(eq(s.nominations.id, n.id));
        const params = (l: 'en' | 'hi') => ({
          subject: l === 'hi' ? sub.nameHi : sub.nameEn,
          deadline: istDate(deadline),
        });
        const link = {
          institutionId: sub.institutionId,
          link: `/talent/athletes/${n.athleteId}`,
          data: { nominationId: n.id },
        };
        if (owner)
          await this.notifications.notify(owner.userId, 'nomination_escalated', params, link, tx, now);
        await this.notifications.notify(n.nominatedBy, 'nomination_waiting', params, link, tx, now);
        escalated++;
      });
    return escalated;
  }
}
