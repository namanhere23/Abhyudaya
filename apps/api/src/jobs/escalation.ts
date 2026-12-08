import { and, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { addDays, istToday, nextEscalationRole, OPEN_CASE_STATES, type CaseState } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { translate } from '@khel/i18n';
import type { ConfigService } from '../modules/config/service';
import type { NotificationService } from '../modules/notifications/service';
import { resolveOwner } from '../modules/alerts/routing';

const fmt = (d: Date) => istToday(d).split('-').reverse().join('-');

/**
 * Escalation (FR-ALR-05), every `alerts.escalation_check_minutes`: an open case past its deadline (and not
 * snoozed) climbs one level of the ladder with a fresh deadline, and both owners are told. At the top of
 * the ladder the deadline is renewed and the owner reminded. Also moves planned cases to "Follow-up due"
 * on the day their follow-up assessment is scheduled.
 */
export class EscalationJob {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
  ) {}

  async run(now = new Date()): Promise<{ escalated: number; reminded: number; followUps: number }> {
    const ladder = await this.config.get<string[]>('alerts.escalation_ladder');
    const c = s.cases;
    const overdue = await this.db
      .select({
        id: c.id,
        type: c.type,
        state: c.state,
        ownerUserId: c.ownerUserId,
        ownerRole: c.ownerRole,
        level: c.escalationLevel,
        version: c.version,
        athleteId: c.athleteId,
        institutionId: c.institutionId,
        districtId: c.districtId,
        deadlineDays: s.alertRules.deadlineDays,
        typeEn: s.alertRules.nameEn,
        typeHi: s.alertRules.nameHi,
        nameEn: sql<string>`coalesce(${s.athletes.nameEn}, ${s.institutions.name}, '')`,
        nameHi: sql<string>`coalesce(${s.athletes.nameHi}, ${s.athletes.nameEn}, ${s.institutions.nameHi}, ${s.institutions.name}, '')`,
      })
      .from(c)
      .innerJoin(s.alertRules, eq(s.alertRules.type, c.type))
      .leftJoin(s.athletes, eq(s.athletes.id, c.athleteId))
      .leftJoin(s.institutions, eq(s.institutions.id, c.institutionId))
      .where(
        and(
          inArray(c.state, [...OPEN_CASE_STATES] as CaseState[]),
          lte(c.deadlineAt, now),
          or(isNull(c.snoozedUntil), lte(c.snoozedUntil, now)),
        ),
      );
    let escalated = 0;
    let reminded = 0;
    for (const k of overdue) {
      const deadlineAt = addDays(now, k.deadlineDays);
      const params = (lang: 'en' | 'hi', role?: string) => ({
        type: lang === 'hi' ? k.typeHi : k.typeEn,
        subject: lang === 'hi' ? k.nameHi : k.nameEn,
        deadline: fmt(deadlineAt),
        role: role ? translate(lang, `roles.${role}`) : '',
      });
      const link = { link: `/alerts/${k.id}`, institutionId: k.institutionId, data: { caseId: k.id } };
      await this.db.transaction(async (tx) => {
        const next = nextEscalationRole(ladder, k.ownerRole);
        const owner = next
          ? await resolveOwner(
              tx,
              next,
              { athleteId: k.athleteId, institutionId: k.institutionId, districtId: k.districtId },
              ladder,
            )
          : null;
        if (owner && owner.userId !== k.ownerUserId) {
          await tx
            .update(c)
            .set({
              ownerUserId: owner.userId,
              ownerPositionId: owner.positionId,
              ownerRole: owner.role,
              escalationLevel: k.level + 1,
              deadlineAt,
              version: k.version + 1,
              updatedAt: now,
            })
            .where(eq(c.id, k.id));
          await tx.insert(s.caseEvents).values({
            caseId: k.id,
            kind: 'escalated',
            data: { fromRole: k.ownerRole, toRole: owner.role, fromUserId: k.ownerUserId },
          });
          await this.notifications.notify(owner.userId, 'case_escalated', (l) => params(l), link, tx, now);
          if (k.ownerUserId)
            await this.notifications.notify(
              k.ownerUserId,
              'case_escalated_from',
              (l) => params(l, owner.role),
              link,
              tx,
              now,
            );
          escalated++;
        } else {
          await tx
            .update(c)
            .set({ deadlineAt, version: k.version + 1, updatedAt: now })
            .where(eq(c.id, k.id));
          await tx
            .insert(s.caseEvents)
            .values({ caseId: k.id, kind: 'deadline_missed', data: { role: k.ownerRole } });
          if (k.ownerUserId)
            await this.notifications.notify(
              k.ownerUserId,
              'case_overdue_top',
              (l) => params(l),
              link,
              tx,
              now,
            );
          reminded++;
        }
      });
    }
    return { escalated, reminded, followUps: await this.followUps(now) };
  }

  private async followUps(now: Date): Promise<number> {
    const c = s.cases;
    const i = s.interventions;
    const today = istToday(now);
    const due = await this.db
      .selectDistinct({
        id: c.id,
        institutionId: c.institutionId,
        version: c.version,
        ownerUserId: c.ownerUserId,
        typeEn: s.alertRules.nameEn,
        typeHi: s.alertRules.nameHi,
        nameEn: sql<string>`coalesce(${s.athletes.nameEn}, '')`,
        nameHi: sql<string>`coalesce(${s.athletes.nameHi}, ${s.athletes.nameEn}, '')`,
      })
      .from(c)
      .innerJoin(i, eq(i.caseId, c.id))
      .innerJoin(s.alertRules, eq(s.alertRules.type, c.type))
      .leftJoin(s.athletes, eq(s.athletes.id, c.athleteId))
      .where(and(eq(c.state, 'action_planned'), eq(i.status, 'planned'), lte(i.followUpOn, today)));
    for (const k of due)
      await this.db.transaction(async (tx) => {
        await tx
          .update(c)
          .set({ state: 'follow_up_due', version: k.version + 1, updatedAt: now })
          .where(eq(c.id, k.id));
        await tx
          .insert(s.caseEvents)
          .values({
            caseId: k.id,
            kind: 'transition',
            fromState: 'action_planned',
            toState: 'follow_up_due',
          });
        if (k.ownerUserId)
          await this.notifications.notify(
            k.ownerUserId,
            'follow_up_due',
            (l) => ({ type: l === 'hi' ? k.typeHi : k.typeEn, subject: l === 'hi' ? k.nameHi : k.nameEn }),
            { link: `/alerts/${k.id}`, institutionId: k.institutionId, data: { caseId: k.id } },
            tx,
            now,
          );
      });
    return due.length;
  }
}
