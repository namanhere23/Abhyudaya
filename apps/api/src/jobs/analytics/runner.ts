import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { RuleViolationError } from '../../lib/errors';
import { athleteAnalytics, istToday } from '@khel/core';
import { RECOMPUTE_TOPIC } from '../../modules/assessment/service';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import type { ConfigService } from '../../modules/config/service';
import { athleteFacts, loadAthletes, loadHistory, loadResults, normSamples } from './facts';
import { chooseNorms } from './norms';
import { runDataQuality } from './quality';
import { loadSettings } from './settings';
import { writeBatch, type StatusChange, type WriteStats } from './write';

/** Outbox topics the analytics engine publishes for the alert engine (P13). */
export const STATUS_CHANGED_TOPIC = 'analytics.status_changed';
export const DATA_CORRECTED_TOPIC = 'analytics.data_corrected';

export interface RunOptions {
  /** Fit a new norm version from the results held, even when one is active. */
  refitNorms?: boolean;
  /** Status date (IST); defaults to today. */
  asOf?: string;
  kind?: 'full' | 'athletes' | 'outbox';
}

export interface RunSummary {
  runId: string;
  kind: string;
  athletes: number;
  normVersion: string | null;
  normsFitted: boolean;
  written: WriteStats;
  statusChanges: number;
  dq: { issues: number; resolved: number; institutions: number } | null;
}

const BATCH = 40;

/**
 * The analytics run (PRD §9.3 ANL): norms, derived scores, maturity, progress status, the four metrics and
 * data quality, recorded in `analytics_runs`. Writes go in small transactions so devices can keep syncing
 * while a full run is in progress.
 */
export class AnalyticsRunner {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly demo: boolean,
  ) {}

  /** An embedded database has one server. Work from its previous process cannot still be running. */
  async closeInterruptedRuns(): Promise<void> {
    await this.db
      .update(s.analyticsRuns)
      .set({ status: 'failed', finishedAt: new Date(), error: 'Server stopped before the run finished.' })
      .where(eq(s.analyticsRuns.status, 'running'));
  }

  /** Recomputes every athlete (nightly, after a norm refit, or on demand by an administrator). */
  async runAll(opts: RunOptions = {}): Promise<RunSummary> {
    return (await this.start(null, { kind: 'full', ...opts })).done;
  }

  /**
   * Starts a full run and returns its id at once; `done` settles when it finishes. Refused while another full
   * run started within the last hour is still running.
   */
  async startAll(opts: RunOptions = {}): Promise<{ runId: string; done: Promise<RunSummary> }> {
    const [busy] = await this.db
      .select({ id: s.analyticsRuns.id })
      .from(s.analyticsRuns)
      .where(
        and(
          eq(s.analyticsRuns.kind, 'full'),
          eq(s.analyticsRuns.status, 'running'),
          gte(s.analyticsRuns.startedAt, new Date(Date.now() - 3_600_000)),
        ),
      )
      .limit(1);
    if (busy) throw new RuleViolationError('run_in_progress', 'An analytics run is already in progress');
    return this.start(null, { kind: 'full', ...opts });
  }

  /** Recomputes the named athletes only (after their results change). */
  runAthletes(ids: string[], opts: RunOptions = {}): Promise<RunSummary> {
    return this.start([...new Set(ids)], { kind: 'athletes', ...opts }).then((x) => x.done);
  }

  private async start(
    ids: string[] | null,
    opts: RunOptions & { kind: string },
  ): Promise<{ runId: string; done: Promise<RunSummary> }> {
    const asOf = opts.asOf ?? istToday();
    const [runRow] = await this.db
      .insert(s.analyticsRuns)
      .values({
        kind: opts.kind,
        status: 'running',
        stats: { asOf, refitNorms: !!opts.refitNorms, athletes: ids?.length ?? 'all' },
      })
      .returning({ id: s.analyticsRuns.id });
    const runId = runRow!.id;
    return { runId, done: this.finish(runId, ids, asOf, opts) };
  }

  private async finish(
    runId: string,
    ids: string[] | null,
    asOf: string,
    opts: RunOptions & { kind: string },
  ) {
    try {
      const summary = await this.compute(runId, ids, asOf, opts);
      await this.db
        .update(s.analyticsRuns)
        .set({ status: 'completed', finishedAt: new Date(), stats: { asOf, ...summary } })
        .where(eq(s.analyticsRuns.id, runId));
      return summary;
    } catch (err) {
      await this.db
        .update(s.analyticsRuns)
        .set({
          status: 'failed',
          finishedAt: new Date(),
          error: err instanceof Error ? err.message : String(err),
        })
        .where(eq(s.analyticsRuns.id, runId));
      throw err;
    }
  }

  private async compute(
    runId: string,
    ids: string[] | null,
    asOf: string,
    opts: RunOptions & { kind: string },
  ): Promise<RunSummary> {
    const hand = await this.config.get<Record<string, number>>(
      'assessment.hand_timing_adjustment_s',
      this.db,
    );
    const athletes = await loadAthletes(this.db, ids);
    const results = await loadResults(this.db, ids, hand);
    const minNFinal = await this.config.getNumber('analytics.norms.min_n_final', this.db);
    const norms = await this.db.transaction((tx) =>
      chooseNorms(tx, {
        refit: !!opts.refitNorms,
        demo: this.demo,
        minNFinal,
        asOf,
        // Norms are always fitted from everyone's results, never from the few athletes of a partial run.
        samples: async () =>
          ids
            ? normSamples(await loadAthletes(tx, null), await loadResults(tx, null, hand))
            : normSamples(athletes, results),
      }),
    );
    const settings = await loadSettings(this.db, this.config, norms ?? { rows: [], version: 'none' });
    const history = await loadHistory(this.db, ids);
    const byAthlete = new Map<string, typeof results>();
    for (const r of results) {
      const g = byAthlete.get(r.athleteId);
      if (g) g.push(r);
      else byAthlete.set(r.athleteId, [r]);
    }

    const written: WriteStats = { derived: 0, progress: 0, metrics: 0, maturity: 0 };
    let statusChanges = 0;
    for (let i = 0; i < athletes.length; i += BATCH) {
      const batch = athletes.slice(i, i + BATCH).map((a) => ({
        athleteId: a.id,
        sportId: a.sportId,
        out: athleteAnalytics(
          athleteFacts(
            a,
            byAthlete.get(a.id) ?? [],
            history.injuries.get(a.id) ?? [],
            history.attendance.get(a.id) ?? [],
            asOf,
          ),
          settings,
        ),
      }));
      await this.db.transaction(async (tx) => {
        const { stats, changes } = await writeBatch(tx, batch, settings.metricConfigVersion);
        for (const k of Object.keys(written) as (keyof WriteStats)[]) written[k] += stats[k];
        statusChanges += changes.length;
        await publishChanges(tx, changes, settings.thresholds.ruleVersion, runId);
      });
    }

    const dq = ids
      ? null
      : await this.db.transaction((tx) =>
          runDataQuality(
            tx,
            this.config,
            asOf,
            results,
            new Map(athletes.map((a) => [a.id, a.institutionId])),
          ),
        );
    return {
      runId,
      kind: opts.kind,
      athletes: athletes.length,
      normVersion: norms?.version ?? null,
      normsFitted: norms?.fitted ?? false,
      written,
      statusChanges,
      dq,
    };
  }

  /**
   * Consumes `analytics.recompute` outbox entries (written when a result is recorded or corrected): one
   * recompute for all the athletes named, then each entry is marked processed. A correction also publishes
   * `analytics.data_corrected`, so alerts raised on the corrected data can be closed (FR-ALR-08).
   */
  async processOutbox(limit = 500): Promise<{ processed: number; athletes: number }> {
    const o = s.outbox;
    const pending = await this.db
      .select({ id: o.id, payload: o.payload })
      .from(o)
      .where(and(eq(o.topic, RECOMPUTE_TOPIC), isNull(o.processedAt), lte(o.availableAt, new Date())))
      .orderBy(asc(o.availableAt))
      .limit(limit);
    if (!pending.length) return { processed: 0, athletes: 0 };
    const ids = [...new Set(pending.map((p) => String(p.payload.athleteId)))];
    try {
      await this.runAthletes(ids, { kind: 'outbox' });
    } catch (err) {
      await this.db
        .update(o)
        .set({ attempts: 1, lastError: err instanceof Error ? err.message : String(err) })
        .where(
          inArray(
            o.id,
            pending.map((p) => p.id),
          ),
        );
      throw err;
    }
    const resultIds = pending.map((p) => String(p.payload.resultId ?? '')).filter(Boolean);
    await this.db.transaction(async (tx) => {
      if (resultIds.length) {
        const corrected = await tx
          .select({
            id: s.results.id,
            athleteId: s.results.athleteId,
            testCode: s.results.testCode,
            supersedesId: s.results.supersedesId,
          })
          .from(s.results)
          .where(inArray(s.results.id, resultIds));
        const rows = corrected.filter((c) => c.supersedesId);
        if (rows.length)
          await tx.insert(o).values(
            rows.map((c) => ({
              topic: DATA_CORRECTED_TOPIC,
              payload: {
                athleteId: c.athleteId,
                testCode: c.testCode,
                resultId: c.id,
                supersedesId: c.supersedesId,
              },
            })),
          );
      }
      await tx
        .update(o)
        .set({ processedAt: new Date() })
        .where(
          inArray(
            o.id,
            pending.map((p) => p.id),
          ),
        );
    });
    return { processed: pending.length, athletes: ids.length };
  }
}

async function publishChanges(tx: DbOrTx, changes: StatusChange[], ruleVersion: string, runId: string) {
  if (!changes.length) return;
  await tx
    .insert(s.outbox)
    .values(changes.map((c) => ({ topic: STATUS_CHANGED_TOPIC, payload: { ...c, ruleVersion, runId } })));
}
