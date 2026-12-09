import { and, desc, eq, gte } from 'drizzle-orm';
import { istToday } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { AlertEngine } from '../modules/alerts/engine';
import type { CoachReviewRunner } from '../modules/coaching/runner';
import type { GamificationRunner } from '../modules/gamification/runner';
import type { ConfigService } from '../modules/config/service';
import type { NotificationService } from '../modules/notifications/service';
import type { ReportService } from '../modules/reports/service';
import type { Nominations } from '../modules/talent/nominations';
import type { TalentRunner } from '../modules/talent/signals';
import type { Trials } from '../modules/talent/trials';
import type { AnalyticsRunner } from './analytics/runner';
import type { EscalationJob } from './escalation';
import type { VideoService } from '../modules/video/service';
import type { GuardianSummaryJob } from '../modules/portal/guardian-summary';
import type { AuditCheckJob } from './audit-check';

/** Alert and notification work run in the same tick (P13). */
export interface AlertJobs {
  engine: AlertEngine;
  escalation: EscalationJob;
  notifications: NotificationService;
}

/** Talent pipeline work (P14): the weekly signal run, nomination escalation and the prospect purge. */
export interface TalentJobs {
  runner: TalentRunner;
  nominations: Nominations;
  trials: Trials;
}

/** Daily jobs added after P20; each runs in its own try/catch so one failure never stops the others. */
export interface SchedulerExtras {
  auditCheck?: AuditCheckJob;
  guardianSummary?: GuardianSummaryJob;
  wearableRetention?: { run(now: Date): Promise<void> };
  /** Match analyses past retention or without a linked athlete's video consent (P25). */
  matchPurge?: { purge(now: Date): Promise<{ purged: number }> };
}

export interface SchedulerLog {
  info(msg: string): void;
  error(obj: unknown, msg: string): void;
}

/**
 * Background work in the API process: picks up recompute requests from the outbox (new and corrected
 * results, FR-ANL-10) and runs the nightly full analytics run, including the first run on a fresh database.
 * One tick at a time; a tick that is still busy is skipped. Not started in tests.
 */
export class Scheduler {
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private lastEscalation = 0;
  private lastEvaluated: string | null = null;
  private lastTalentDay: string | null = null;
  private lastCoachingDay: string | null = null;
  private lastGamificationDay: string | null = null;
  private lastReportsCheck = 0;
  private lastVideoPurgeDay: string | null = null;
  private lastMatchPurgeDay: string | null = null;

  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly analytics: AnalyticsRunner,
    private readonly log: SchedulerLog,
    private readonly alerts?: AlertJobs,
    private readonly talent?: TalentJobs,
    private readonly coaching?: CoachReviewRunner,
    private readonly gamification?: GamificationRunner,
    private readonly reports?: ReportService,
    private readonly videos?: VideoService,
    private readonly extras: SchedulerExtras = {},
  ) {}

  async start(): Promise<void> {
    const { outboxSeconds } = await this.config.get<{ outboxSeconds: number }>('analytics.schedule');
    this.timer = setInterval(() => void this.tick(), outboxSeconds * 1000);
    this.timer.unref();
    void this.tick();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One pass: outbox first, then the nightly run when it is due. Exposed for tests. */
  async tick(now = new Date()): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const { processed, athletes } = await this.analytics.processOutbox();
      if (processed)
        this.log.info(`analytics: recomputed ${athletes} athlete(s) from ${processed} outbox entries`);
      if (await this.nightlyDue(now)) {
        const summary = await this.analytics.runAll({ asOf: istToday(now) });
        this.log.info(`analytics: full run ${summary.runId} over ${summary.athletes} athletes`);
      }
    } catch (err) {
      this.log.error(err, 'analytics scheduler tick failed');
    }
    try {
      if (this.alerts) await this.alertTick(this.alerts, now);
    } catch (err) {
      this.log.error(err, 'alerts scheduler tick failed');
    }
    try {
      if (this.talent) await this.talentTick(this.talent, now);
    } catch (err) {
      this.log.error(err, 'talent scheduler tick failed');
    }
    try {
      if (this.coaching) await this.coachingTick(this.coaching, now);
    } catch (err) {
      this.log.error(err, 'coaching scheduler tick failed');
    }
    try {
      if (this.gamification) await this.gamificationTick(this.gamification, now);
    } catch (err) {
      this.log.error(err, 'gamification scheduler tick failed');
    }
    try {
      if (this.reports) await this.reportsTick(this.reports, now);
    } catch (err) {
      this.log.error(err, 'reports scheduler tick failed');
    }
    try {
      if (this.videos) await this.videoTick(this.videos, now);
    } catch (err) {
      this.log.error(err, 'video purge failed');
    }
    try {
      if (this.extras.matchPurge) await this.matchTick(this.extras.matchPurge, now);
    } catch (err) {
      this.log.error(err, 'match analysis purge failed');
    }
    try {
      if (this.extras.auditCheck) {
        const r = await this.extras.auditCheck.run(now);
        if (r.ran && !r.ok) this.log.error(r, `audit: chain broken at event ${r.brokenAtSeq}`);
        else if (r.ran) this.log.info(`audit: chain verified over ${r.checked} event(s)`);
      }
    } catch (err) {
      this.log.error(err, 'audit integrity check failed');
    }
    try {
      await this.extras.wearableRetention?.run(now);
    } catch (err) {
      this.log.error(err, 'wearable retention failed');
    }
    try {
      if (this.extras.guardianSummary) {
        const r = await this.extras.guardianSummary.run(now);
        if (r.ran) this.log.info(`guardian summary ${r.month}: ${r.sent} sent, ${r.skipped} skipped`);
      }
    } catch (err) {
      this.log.error(err, 'guardian monthly summary failed');
    } finally {
      this.busy = false;
    }
  }

  /** Match analysis retention and consent purge (P25), once a day. */
  private async matchTick(jobs: NonNullable<SchedulerExtras['matchPurge']>, now: Date): Promise<void> {
    const day = istToday(now);
    if (this.lastMatchPurgeDay === day) return;
    const { purged } = await jobs.purge(now);
    this.lastMatchPurgeDay = day;
    if (purged) this.log.info(`match: removed ${purged} analysis(es) past retention or without consent`);
  }

  /** Video retention and consent purge (FR-VID-04), once a day. */
  private async videoTick(videos: VideoService, now: Date): Promise<void> {
    const day = istToday(now);
    if (this.lastVideoPurgeDay === day) return;
    const { purged } = await videos.purge(now);
    this.lastVideoPurgeDay = day;
    if (purged) this.log.info(`video: purged ${purged} video(s) past retention or without consent`);
  }

  /**
   * Alerts: consume analytics status changes; once a day, after the day's full analytics run, evaluate every
   * rule; escalate overdue cases on their own interval; deliver due messages and the daily digest.
   */
  private async alertTick(a: AlertJobs, now: Date): Promise<void> {
    const out = await a.engine.processOutbox(now);
    if (out.processed)
      this.log.info(
        `alerts: ${out.opened} case(s) opened, ${out.closed} closed from ${out.processed} events`,
      );
    const today = istToday(now);
    if (this.lastEvaluated !== today && (await this.fullRunOn(today))) {
      const summary = await a.engine.evaluate({ now });
      this.lastEvaluated = today;
      const opened = Object.values(summary.types).reduce((n, t) => n + t.opened, 0);
      this.log.info(`alerts: daily evaluation opened ${opened} case(s)`);
    }
    const minutes = await this.config.get<number>('alerts.escalation_check_minutes');
    if (now.getTime() - this.lastEscalation >= minutes * 60_000) {
      const e = await a.escalation.run(now);
      this.lastEscalation = now.getTime();
      if (e.escalated + e.reminded + e.followUps)
        this.log.info(
          `alerts: escalated ${e.escalated}, reminded ${e.reminded}, follow-ups due ${e.followUps}`,
        );
    }
    await a.notifications.dispatch(now);
    await a.notifications.digest(now);
  }

  /**
   * Talent, once a day after the day's full analytics run: the weekly signal run on its weekday, escalation of
   * unacknowledged nominations and the purge of trial prospects past retention.
   */
  private async talentTick(t: TalentJobs, now: Date): Promise<void> {
    const today = istToday(now);
    if (this.lastTalentDay === today || !(await this.fullRunOn(today))) return;
    if (await t.runner.due(now)) {
      const run = await t.runner.run(now);
      this.log.info(`talent: ${run.signals} signal(s), ${run.watchlist} on the watchlist`);
    }
    const escalated = await t.nominations.escalate(now);
    if (escalated) this.log.info(`talent: escalated ${escalated} nomination(s)`);
    const purged = await t.trials.purge(now);
    if (purged) this.log.info(`talent: purged ${purged} trial prospect(s) past retention`);
    this.lastTalentDay = today;
  }

  /**
   * Coach summaries, once a day after the day's full analytics run: every review period that has ended
   * and has no summaries yet (on a fresh database, the configured number of recent periods).
   */
  private async coachingTick(runner: CoachReviewRunner, now: Date): Promise<void> {
    const today = istToday(now);
    if (this.lastCoachingDay === today || !(await this.fullRunOn(today))) return;
    for (const run of await runner.tick(now))
      this.log.info(`coaching: ${run.units} coach summaries for the period ending ${run.periodEnd}`);
    this.lastCoachingDay = today;
  }

  /** Daily, after the full analytics run (and the coach review, which coach badges read). */
  private async gamificationTick(runner: GamificationRunner, now: Date): Promise<void> {
    const today = istToday(now);
    if (this.lastGamificationDay === today || !(await this.fullRunOn(today))) return;
    const run = await runner.tick(now);
    this.log.info(
      `gamification: ${run.awards} awards, ${run.personalRecords.added} personal records, ${run.xpRows} XP rows`,
    );
    this.lastGamificationDay = today;
  }

  private async fullRunOn(day: string): Promise<boolean> {
    const runs = await this.db
      .select({ startedAt: s.analyticsRuns.startedAt })
      .from(s.analyticsRuns)
      .where(and(eq(s.analyticsRuns.kind, 'full'), eq(s.analyticsRuns.status, 'completed')))
      .orderBy(desc(s.analyticsRuns.startedAt))
      .limit(1);
    return !!runs[0] && istToday(runs[0].startedAt) === day;
  }

  /** Due when no full run has completed today (IST) and the nightly hour has passed, or never ran at all. */
  async nightlyDue(now: Date): Promise<boolean> {
    const { nightlyHourIst } = await this.config.get<{ nightlyHourIst: number }>('analytics.schedule');
    const [last] = await this.db
      .select({ startedAt: s.analyticsRuns.startedAt })
      .from(s.analyticsRuns)
      .where(and(eq(s.analyticsRuns.kind, 'full'), eq(s.analyticsRuns.status, 'completed')))
      .orderBy(desc(s.analyticsRuns.startedAt))
      .limit(1);
    if (!last) return true;
    const today = istToday(now);
    if (istToday(last.startedAt) === today) return false;
    const [running] = await this.db
      .select({ id: s.analyticsRuns.id })
      .from(s.analyticsRuns)
      .where(
        and(
          eq(s.analyticsRuns.kind, 'full'),
          eq(s.analyticsRuns.status, 'running'),
          gte(s.analyticsRuns.startedAt, new Date(now.getTime() - 3_600_000)),
        ),
      )
      .limit(1);
    if (running) return false;
    const istHour = new Date(now.getTime() + 330 * 60_000).getUTCHours();
    return istHour >= nightlyHourIst;
  }

  /** Scheduled reports (FR-DSH-04): checked every quarter of an hour; each schedule runs once per period. */
  private async reportsTick(reports: ReportService, now: Date): Promise<void> {
    if (now.getTime() - this.lastReportsCheck < 15 * 60_000) return;
    this.lastReportsCheck = now.getTime();
    const r = await reports.tick(now);
    if (r.generated || r.failed || r.skipped)
      this.log.info(
        `reports: ${r.generated} generated, ${r.emailed} emailed, ${r.failed} failed, ${r.skipped} skipped`,
      );
  }
}
