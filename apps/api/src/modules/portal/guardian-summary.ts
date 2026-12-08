import { and, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import { schema as s, type Db } from '@khel/db';
import { translate, type Lang } from '@khel/i18n';
import type { AuditService } from '../../plugins/audit';
import type { ConfigService } from '../config/service';
import type { Channel, NotificationService } from '../notifications/service';

interface SummaryConfig {
  /** Day of the month (IST) from which last month's summary goes out. */
  dayOfMonth: number;
  hourIst: number;
  /** Channels in order of preference; the in-app inbox is always used for guardians with an account. */
  channels: ('whatsapp' | 'sms')[];
  /** Language for guardians without an account (they have no language setting). */
  lang: Lang;
}

export interface GuardianSummaryRun {
  ran: boolean;
  month: string;
  sent: number;
  skipped: number;
}

const IST_MS = 330 * 60_000;
const ACTION = 'portal.guardian_summary';

/** The IST month before `now` as 'YYYY-MM', with its first day and the first day of the next month. */
export function previousIstMonth(now: Date): { month: string; from: string; to: string } {
  const ist = new Date(now.getTime() + IST_MS);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth(); // 0-based: the current month, so last month is m-1
  const first = new Date(Date.UTC(y, m - 1, 1));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { month: iso(first).slice(0, 7), from: iso(first), to: iso(new Date(Date.UTC(y, m, 1))) };
}

const monthLabel = (month: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));

/**
 * A short monthly message to guardians (FR-ATH-02): last month's attendance and the current progress status,
 * only for athletes whose consent includes guardian messages. Guardians with an account get it through the
 * notification service (in-app plus the configured channels, honouring their preferences and quiet hours);
 * the others are sent one WhatsApp or SMS directly. Each month is claimed once in the audit log before any
 * message goes, so a restart never messages a family twice.
 */
export class GuardianSummaryJob {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  async run(now: Date = new Date()): Promise<GuardianSummaryRun> {
    const cfg = await this.config.get<SummaryConfig>('portal.guardian_summary');
    const { month, from, to } = previousIstMonth(now);
    const ist = new Date(now.getTime() + IST_MS);
    const day = ist.getUTCDate();
    const due = day > cfg.dayOfMonth || (day === cfg.dayOfMonth && ist.getUTCHours() >= cfg.hourIst);
    const none = { ran: false, month, sent: 0, skipped: 0 };
    if (!due) return none;

    const claimed = await this.db.transaction(async (tx) => {
      // One process claims the month; a second one (or a rerun) finds the claim and stops.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ACTION}))`);
      const [done] = await tx
        .select({ seq: s.auditEvents.seq })
        .from(s.auditEvents)
        .where(and(eq(s.auditEvents.action, ACTION), sql`${s.auditEvents.details}->>'month' = ${month}`))
        .limit(1);
      if (done) return false;
      await this.audit.append({ action: ACTION, objectType: 'portal', details: { month } }, tx);
      return true;
    });
    if (!claimed) return none;

    const families = await this.db
      .select({
        athleteId: s.athletes.id,
        nameEn: s.athletes.nameEn,
        nameHi: s.athletes.nameHi,
        guardianUserId: s.guardians.userId,
        institutionId: s.athletes.primaryInstitutionId,
        phone: s.guardians.phone,
      })
      .from(s.athletes)
      .innerJoin(s.guardians, and(eq(s.guardians.athleteId, s.athletes.id), isNull(s.guardians.deletedAt)))
      .where(
        and(
          eq(s.athletes.status, 'active'),
          isNull(s.athletes.deletedAt),
          sql`${s.athletes.consentPurposes} @> '["guardian_messages"]'::jsonb`,
        ),
      );
    if (!families.length) return { ran: true, month, sent: 0, skipped: 0 };

    const ts = s.trainingSessions;
    const att = s.attendance;
    const attendance = await this.db
      .select({
        athleteId: att.athleteId,
        sessions: sql<number>`count(*)::int`,
        attended: sql<number>`count(*) filter (where ${att.status} = 'present')::int`,
      })
      .from(att)
      .innerJoin(ts, eq(ts.id, att.sessionId))
      .where(
        and(isNull(att.deletedAt), isNull(ts.deletedAt), gte(ts.sessionDate, from), lt(ts.sessionDate, to)),
      )
      .groupBy(att.athleteId);
    const byAthlete = new Map(attendance.map((a) => [a.athleteId, a]));
    const statuses = (await this.db.execute(sql`
      select distinct on (athlete_id) athlete_id as "athleteId", status
      from progress_status order by athlete_id, cycle_end desc, created_at desc`)) as unknown as {
      rows: { athleteId: string; status: string }[];
    };
    const statusOf = new Map(statuses.rows.map((r) => [r.athleteId, r.status]));

    let sent = 0;
    let skipped = 0;
    for (const f of families) {
      const a = byAthlete.get(f.athleteId) ?? { sessions: 0, attended: 0 };
      const params = (lang: Lang) => ({
        name: lang === 'hi' ? (f.nameHi ?? f.nameEn) : f.nameEn,
        month: monthLabel(month, lang),
        attended: a.attended,
        sessions: a.sessions,
        attendancePct: a.sessions ? Math.round((a.attended / a.sessions) * 100) : 0,
        status: translate(lang, `status.${statusOf.get(f.athleteId) ?? 'insufficient_data'}`),
      });
      if (f.guardianUserId) {
        const id = await this.notifications.notify(
          f.guardianUserId,
          'guardian_monthly',
          params,
          {
            link: '/portal',
            institutionId: f.institutionId,
            channels: ['in_app', ...cfg.channels] as Channel[],
          },
          this.db,
          now,
        );
        if (id) sent++;
        else skipped++;
      } else {
        const out = await this.notifications.sendDirect(
          f.phone,
          cfg.lang,
          'guardian_monthly',
          params(cfg.lang),
          cfg.channels,
          f.institutionId,
        );
        if (out) sent++;
        else skipped++;
      }
    }
    return { ran: true, month, sent, skipped };
  }
}
