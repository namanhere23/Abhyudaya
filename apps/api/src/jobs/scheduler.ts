import { and, desc, eq, gte } from 'drizzle-orm';
import { istToday } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { ConfigService } from '../modules/config/service';
import type { AnalyticsRunner } from './analytics/runner';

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

  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly analytics: AnalyticsRunner,
    private readonly log: SchedulerLog,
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
    } finally {
      this.busy = false;
    }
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
}
