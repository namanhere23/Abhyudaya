import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { istToday, type Role } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { ConfigService } from '../modules/config/service';
import type { NotificationService } from '../modules/notifications/service';
import type { AuditService, AuditVerification } from '../plugins/audit';

export interface AuditCheckSettings {
  /** The check runs once per IST day, at or after this hour. */
  hourIst: number;
  /** Every active holder of these roles is told when the chain is broken. */
  notifyRoles: Role[];
}

export const AUDIT_CHECK_ACTION = 'audit.integrity_checked';

/**
 * The daily integrity check of the hash-chained audit log (FR-ADM-03). The outcome is itself an audit
 * event, which also tells the next run (on any instance, after any restart) that today's check is done.
 * A broken chain notifies the administrators named in config.
 */
export class AuditCheckJob {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  async run(now = new Date()): Promise<AuditVerification & { ran: boolean }> {
    const skipped = { ran: false, ok: true, checked: 0, brokenAtSeq: null, reason: null };
    const settings = await this.config.get<AuditCheckSettings>('audit.integrity_check');
    const istHour = new Date(now.getTime() + 330 * 60_000).getUTCHours();
    if (istHour < settings.hourIst) return skipped;
    const today = istToday(now);
    const [last] = await this.db
      .select({ day: sql<string | null>`${s.auditEvents.details}->>'day'` })
      .from(s.auditEvents)
      .where(eq(s.auditEvents.action, AUDIT_CHECK_ACTION))
      .orderBy(desc(s.auditEvents.seq))
      .limit(1);
    if (last?.day === today) return skipped;

    const result = await this.audit.verify();
    await this.db.transaction(async (tx) => {
      await this.audit.append(
        {
          action: AUDIT_CHECK_ACTION,
          objectType: 'audit',
          details: { ok: result.ok, checked: result.checked, brokenAtSeq: result.brokenAtSeq, day: today },
        },
        tx,
      );
      if (result.ok) return;
      const holders = await tx
        .selectDistinct({ userId: s.positions.holderUserId })
        .from(s.positions)
        .where(
          and(
            inArray(s.positions.role, settings.notifyRoles),
            eq(s.positions.isActive, true),
            sql`${s.positions.holderUserId} is not null`,
          ),
        )
        .orderBy(asc(s.positions.holderUserId));
      for (const h of holders)
        await this.notifications.notify(
          h.userId!,
          'audit_chain_broken',
          { seq: result.brokenAtSeq ?? 0 },
          { link: '/admin/audit' },
          tx,
          now,
        );
    });
    return { ...result, ran: true };
  }
}
