import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import {
  daysBetween,
  istToday,
  lastCompletePeriod,
  parsePeriod,
  watermarkText,
  type Period,
  type PeriodKind,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { translate, type Lang } from '@khel/i18n';
import type { EmailAdapter } from '../../adapters/email';
import type { FileStorage } from '../../adapters/storage';
import { ForbiddenError, NotFoundError, RuleViolationError } from '../../lib/errors';
import { readStoredFile, storeGenerated } from '../../lib/files';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { CoachProfile } from '../coaching/profile';
import type { CoachReviews } from '../coaching/reviews';
import type { ConfigService } from '../config/service';
import type { DashboardService } from '../dashboards/service';
import type { NarrativeService } from '../narratives/service';
import { rowsOf } from '../talent/sql';
import { athleteReport, coachReport, scopeReport } from './content';
import { date, labeller, renderReport, type ReportDoc } from './document';

/** The standard reports (FR-DSH-04): what each is about and how often it is scheduled. */
export const REPORT_KINDS = {
  institution_monthly: { subject: 'institution', period: 'month' },
  district_monthly: { subject: 'district', period: 'month' },
  state_quarterly: { subject: 'state', period: 'quarter' },
  athlete_progress: { subject: 'athlete', period: 'month' },
  coach_review_pack: { subject: 'coach', period: 'quarter' },
} as const satisfies Record<string, { subject: string; period: PeriodKind }>;
export type ReportKind = keyof typeof REPORT_KINDS;
export const SCHEDULABLE: ReportKind[] = ['institution_monthly', 'district_monthly', 'state_quarterly'];

export interface ReportRequest {
  kind: ReportKind;
  subjectId?: string;
  period?: string;
  lang: Lang;
}

export interface ScheduleInput {
  kind: ReportKind;
  subjectId?: string;
  lang: Lang;
  recipients: string[];
}

interface ReportsSettings {
  runDay: number;
  runHourIst: number;
}

const FREQUENCY: Record<PeriodKind, 'monthly' | 'quarterly'> = { month: 'monthly', quarter: 'quarterly' };

/** Report centre (PRD S11): generate, list, download, schedule and email standard reports. */
export class ReportService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly storage: FileStorage,
    private readonly email: EmailAdapter,
    private readonly dashboards: DashboardService,
    private readonly coachProfile: CoachProfile,
    private readonly coachReviews: CoachReviews,
    private readonly narratives?: NarrativeService,
  ) {}

  /** The report's subject must be inside the user's reports.generate scope (404 for records, 403 for areas). */
  async authorize(user: AuthUser, kind: ReportKind, subjectId: string | null) {
    await this.policy.require(user, 'reports.generate');
    const subject = REPORT_KINDS[kind].subject;
    if (subject !== 'state' && !subjectId)
      throw new RuleViolationError('choose_subject', 'Choose what the report is about', [
        { path: 'subjectId', message: 'Required' },
      ]);
    if (subject === 'institution') return this.policy.assertInstitution(user, 'reports.generate', subjectId!);
    if (subject === 'athlete') return this.policy.assertAthlete(user, 'reports.generate', subjectId!);
    if (subject === 'coach') return this.policy.assertCoach(user, 'reports.generate', subjectId!);
    if (!(await this.policy.containsNode(user, subject, subject === 'state' ? null : subjectId)))
      throw new ForbiddenError();
  }

  private period(kind: ReportKind, key: string | undefined, today: string): Period {
    if (!key) return lastCompletePeriod(REPORT_KINDS[kind].period, today);
    const p = parsePeriod(key);
    if (!p || p.from > today)
      throw new RuleViolationError(
        'bad_period',
        'Choose a month (2026-11) or quarter (2026-Q3) that has started',
        [{ path: 'period', message: 'Expected YYYY-MM or YYYY-Qn, not in the future' }],
      );
    return p;
  }

  private async watermarkFor(user: AuthUser, jobId: string, at: Date) {
    const [u] = await rowsOf<{ name: string | null; title: string | null }>(
      this.db,
      sql`select u.display_name name, p.title from users u left join positions p on p.id = ${user.positionId}
        where u.id = ${user.userId}`,
    );
    return watermarkText({
      userName: u?.name ?? 'user',
      positionTitle: u?.title ?? user.role,
      at: at.toISOString(),
      exportId: jobId,
    });
  }

  private async content(
    user: AuthUser,
    kind: ReportKind,
    subjectId: string | null,
    period: Period,
    lang: Lang,
    now: Date,
  ): Promise<ReportDoc> {
    const doc = await this.body(user, kind, subjectId, period, lang, now);
    return this.withNarrative(doc, kind, subjectId, period, lang);
  }

  /** An approved narrative for the subject and month opens the report, labelled as reviewed (FR-NAR-02, 03). */
  private async withNarrative(
    doc: ReportDoc,
    kind: ReportKind,
    subjectId: string | null,
    period: Period,
    lang: Lang,
  ): Promise<ReportDoc> {
    const subject = REPORT_KINDS[kind].subject;
    const narrativeKind =
      subject === 'athlete'
        ? 'athlete_summary'
        : subject === 'institution'
          ? 'institution_report'
          : subject === 'district'
            ? 'district_report'
            : null;
    if (!this.narratives || !narrativeKind || !subjectId || period.kind !== 'month') return doc;
    const n = await this.narratives.approvedFor(narrativeKind, subjectId, period.key, lang);
    if (!n) return doc;
    const L = labeller(lang);
    const reviewer = L.name(n.approvedBy?.name, n.approvedBy?.nameHi);
    const note = L.one(n.generator === 'llm' ? 'narrative.pdf.drafted' : 'narrative.pdf.template', {
      name: reviewer,
      date: date(n.approvedAt),
    });
    return {
      ...doc,
      sections: [{ heading: L.both('narrative.pdf.heading'), paragraph: n.text, note }, ...doc.sections],
    };
  }

  private async body(
    user: AuthUser,
    kind: ReportKind,
    subjectId: string | null,
    period: Period,
    lang: Lang,
    now: Date,
  ): Promise<ReportDoc> {
    const subject = REPORT_KINDS[kind].subject;
    if (subject === 'athlete') return athleteReport(this.db, subjectId!, period, lang);
    if (subject === 'coach')
      return coachReport(
        this.db,
        user,
        subjectId!,
        this.coachProfile,
        this.coachReviews,
        { ...period, to: period.to < istToday(now) ? period.to : istToday(now) },
        lang,
        now,
      );
    const summary = await this.dashboards.build(
      { level: subject, id: subject === 'state' ? null : subjectId },
      period.key,
      now,
    );
    return scopeReport(kind, summary, lang);
  }

  /** Generates a report now; the job row records it whether it succeeds or fails. */
  async generate(user: AuthUser, input: ReportRequest, opts: { scheduleId?: string; now?: Date } = {}) {
    const now = opts.now ?? new Date();
    const subjectId = REPORT_KINDS[input.kind].subject === 'state' ? null : (input.subjectId ?? null);
    await this.authorize(user, input.kind, subjectId);
    const period = this.period(input.kind, input.period, istToday(now));
    const [job] = await this.db
      .insert(s.reportJobs)
      .values({
        kind: input.kind,
        scopeLevel: REPORT_KINDS[input.kind].subject,
        scopeId: subjectId,
        period: period.key,
        lang: input.lang,
        status: 'running',
        requestedBy: user.userId,
        scheduleId: opts.scheduleId ?? null,
      })
      .returning();
    try {
      const doc = await this.content(user, input.kind, subjectId, period, input.lang, now);
      const bytes = await renderReport(doc, await this.watermarkFor(user, job!.id, now), now, input.lang);
      const fileName = `${input.kind}-${period.key}.pdf`;
      const fileId = await storeGenerated(
        this.storage,
        user.userId,
        'report',
        { fileName, mimeType: 'application/pdf', bytes },
        this.db,
      );
      await this.db
        .update(s.reportJobs)
        .set({ status: 'ready', fileId, finishedAt: new Date(), updatedAt: new Date() })
        .where(eq(s.reportJobs.id, job!.id));
      return { job: { ...job!, status: 'ready' as const, fileId }, doc, bytes, fileName };
    } catch (err) {
      await this.db
        .update(s.reportJobs)
        .set({
          status: 'failed',
          error: err instanceof Error ? err.message.slice(0, 500) : 'failed',
          finishedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(s.reportJobs.id, job!.id));
      throw err;
    }
  }

  /** Reports you asked for, and those of schedules you set up. */
  async list(user: AuthUser, limit = 50) {
    return rowsOf<{
      id: string;
      kind: string;
      scopeLevel: string;
      scopeId: string | null;
      subjectName: string | null;
      period: string;
      lang: string;
      status: string;
      error: string | null;
      scheduled: boolean;
      createdAt: string;
      finishedAt: string | null;
    }>(
      this.db,
      sql`select j.id, j.kind, j.scope_level "scopeLevel", j.scope_id "scopeId",
          coalesce(i.name, d.name, a.name_en, c.name_en) "subjectName", j.period, j.lang, j.status, j.error,
          j.schedule_id is not null scheduled, j.created_at::text "createdAt", j.finished_at::text "finishedAt"
        from report_jobs j
        left join institutions i on j.scope_level = 'institution' and i.id = j.scope_id
        left join districts d on j.scope_level = 'district' and d.id = j.scope_id
        left join athletes a on j.scope_level = 'athlete' and a.id = j.scope_id
        left join coaches c on j.scope_level = 'coach' and c.id = j.scope_id
        where j.requested_by = ${user.userId}
          or j.schedule_id in (select id from report_schedules where created_by = ${user.userId})
        order by j.created_at desc limit ${limit}`,
    );
  }

  /** The PDF of a ready report: yours, or any report about something in your scope. */
  async download(user: AuthUser, jobId: string) {
    const [job] = await this.db.select().from(s.reportJobs).where(eq(s.reportJobs.id, jobId));
    if (!job) throw new NotFoundError('Report');
    const mine =
      job.requestedBy === user.userId ||
      (job.scheduleId &&
        (
          await this.db
            .select({ id: s.reportSchedules.id })
            .from(s.reportSchedules)
            .where(
              and(eq(s.reportSchedules.id, job.scheduleId), eq(s.reportSchedules.createdBy, user.userId)),
            )
        ).length > 0);
    if (!mine) await this.authorize(user, job.kind as ReportKind, job.scopeId);
    if (job.status !== 'ready' || !job.fileId)
      throw new RuleViolationError('report_not_ready', 'This report is not ready', [
        { path: 'id', message: job.status },
      ]);
    return readStoredFile(this.storage, job.fileId, this.db);
  }

  /* -------------------------------- schedules -------------------------------- */

  async schedules(user: AuthUser) {
    return this.db
      .select()
      .from(s.reportSchedules)
      .where(and(eq(s.reportSchedules.createdBy, user.userId), eq(s.reportSchedules.active, true)))
      .orderBy(desc(s.reportSchedules.createdAt))
      .then((rows) =>
        rows.map((r) => ({
          id: r.id,
          kind: r.kind,
          scopeLevel: r.scopeLevel,
          scopeId: r.scopeId,
          frequency: r.frequency,
          lang: r.lang,
          recipients: r.recipients,
          createdAt: r.createdAt.toISOString(),
        })),
      );
  }

  async schedule(user: AuthUser, input: ScheduleInput) {
    if (!SCHEDULABLE.includes(input.kind))
      throw new RuleViolationError(
        'not_schedulable',
        'Only institution, district and state reports can be scheduled',
        [{ path: 'kind', message: `One of ${SCHEDULABLE.join(', ')}` }],
      );
    const subjectId = REPORT_KINDS[input.kind].subject === 'state' ? null : (input.subjectId ?? null);
    await this.authorize(user, input.kind, subjectId);
    const [row] = await this.db
      .insert(s.reportSchedules)
      .values({
        kind: input.kind,
        scopeLevel: REPORT_KINDS[input.kind].subject,
        scopeId: subjectId,
        frequency: FREQUENCY[REPORT_KINDS[input.kind].period],
        lang: input.lang,
        recipients: [...new Set(input.recipients.map((r) => r.toLowerCase()))],
        createdBy: user.userId,
      })
      .returning({ id: s.reportSchedules.id });
    return { id: row!.id };
  }

  async unschedule(user: AuthUser, id: string) {
    const rows = await this.db
      .update(s.reportSchedules)
      .set({ active: false, updatedAt: new Date() })
      .where(
        and(
          eq(s.reportSchedules.id, id),
          eq(s.reportSchedules.createdBy, user.userId),
          eq(s.reportSchedules.active, true),
        ),
      )
      .returning({ id: s.reportSchedules.id });
    if (!rows.length) throw new NotFoundError('Schedule');
    return { id, active: false };
  }

  /** The creator's current position, so a scheduled report never reaches beyond what they may see now. */
  private async creator(userId: string): Promise<AuthUser | null> {
    const [p] = await this.db
      .select()
      .from(s.positions)
      .innerJoin(s.users, eq(s.users.id, s.positions.holderUserId))
      .where(
        and(eq(s.positions.holderUserId, userId), eq(s.positions.isActive, true), eq(s.users.isActive, true)),
      )
      .limit(1);
    if (!p) return null;
    return {
      userId,
      positionId: p.positions.id,
      role: p.positions.role,
      scopeLevel: p.positions.scopeLevel,
      scopeId: p.positions.scopeId,
    } as AuthUser;
  }

  /**
   * Scheduler: each active schedule's last complete period, from `runDay` days after it ends at `runHourIst`,
   * once per schedule and period. Generates the report as its creator and emails it to the recipients.
   */
  async tick(now = new Date()) {
    const settings = await this.config.get<ReportsSettings>('reports.settings');
    const today = istToday(now);
    const hour = new Date(now.getTime() + 330 * 60_000).getUTCHours();
    const out = { generated: 0, emailed: 0, skipped: 0, failed: 0 };
    if (hour < settings.runHourIst) return out;
    const schedules = await this.db
      .select()
      .from(s.reportSchedules)
      .where(eq(s.reportSchedules.active, true));
    if (!schedules.length) return out;
    const done = await this.db
      .select({ scheduleId: s.reportJobs.scheduleId, period: s.reportJobs.period })
      .from(s.reportJobs)
      .where(
        and(
          inArray(
            s.reportJobs.scheduleId,
            schedules.map((x) => x.id),
          ),
          or(eq(s.reportJobs.status, 'ready'), eq(s.reportJobs.status, 'running')),
        ),
      );
    const seen = new Set(done.map((d) => `${d.scheduleId}|${d.period}`));
    for (const sc of schedules) {
      const kind = sc.kind as ReportKind;
      if (!(kind in REPORT_KINDS)) continue;
      const period = lastCompletePeriod(REPORT_KINDS[kind].period, today);
      if (daysBetween(period.to, today) < settings.runDay || seen.has(`${sc.id}|${period.key}`)) continue;
      const user = sc.createdBy ? await this.creator(sc.createdBy) : null;
      if (!user) {
        out.skipped++;
        continue;
      }
      try {
        const r = await this.generate(
          user,
          { kind, subjectId: sc.scopeId ?? undefined, period: period.key, lang: sc.lang },
          { scheduleId: sc.id, now },
        );
        out.generated++;
        if (sc.recipients.length) {
          const params = {
            report: translate(sc.lang, `reports.kind.${kind}`),
            place: r.doc.place,
            period: period.key,
          };
          await this.email.send({
            to: sc.recipients,
            subject: translate(sc.lang, 'reports.mail.subject', params),
            text: translate(sc.lang, 'reports.mail.body', params),
            attachments: [{ fileName: r.fileName, mimeType: 'application/pdf', bytes: r.bytes }],
          });
          out.emailed++;
        }
      } catch {
        out.failed++;
      }
    }
    return out;
  }
}
