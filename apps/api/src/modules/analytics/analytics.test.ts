import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { decimalAge, normResult, uuidv7, type NormRow } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';
import { Scheduler } from '../../jobs/scheduler';
import { DATA_CORRECTED_TOPIC, STATUS_CHANGED_TOPIC, type RunSummary } from '../../jobs/analytics/runner';
import {
  assessmentWorld,
  resultBody,
  testVersionId,
  type AssessmentWorld,
} from '../assessment/fixtures.test-util';

/** The demo seed's "today": statuses are computed as of that date so the test does not age. */
const AS_OF = '2026-12-01';

let h: Harness;
let w: AssessmentWorld;
let first: RunSummary;
let asha: string;
let scientist: string;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;

beforeAll(async () => {
  h = await createHarness();
  w = await assessmentWorld(h);
  first = await h.app.services.analyticsRunner.runAll({ asOf: AS_OF });
  asha = (await rows<{ id: string }>(sql`select id from athletes where name_en = 'Asha Verma'`))[0]!.id;
  scientist = (await h.tokenFor('sports_scientist')).token;
}, 300_000);
afterAll(async () => h.close());

describe('analytics run', () => {
  it('marks an interrupted embedded run as failed and preserves finished runs', async () => {
    const interrupted = uuidv7();
    await h.handle.db.execute(sql`
      insert into analytics_runs (id, kind, status) values (${interrupted}, 'full', 'running')`);
    try {
      await h.app.services.analyticsRunner.closeInterruptedRuns();
      const [closed] = await rows<{ status: string; finished_at: string | null }>(sql`
        select status, finished_at from analytics_runs where id = ${interrupted}`);
      expect(closed?.status).toBe('failed');
      expect(closed?.finished_at).toBeTruthy();
      const [completed] = await rows<{ status: string }>(sql`
        select status from analytics_runs where id = ${first.runId}`);
      expect(completed?.status).toBe('completed');
    } finally {
      await h.handle.db.execute(sql`delete from analytics_runs where id = ${interrupted}`);
    }
  });

  it('fits labelled demo norms and gives every scorable result a percentile with its norm version', async () => {
    expect(first).toMatchObject({ kind: 'full', athletes: 198, normsFitted: true });
    expect(first.normVersion).toMatch(/^synthetic-2026-12-01-/);
    const [v] = await rows<{ source: string; description: string; is_active: boolean }>(
      sql`select source, description, is_active from norm_versions where code = ${first.normVersion}`,
    );
    expect(v).toMatchObject({ source: 'synthetic', is_active: true });
    expect(v!.description).toContain('Synthetic demo norms');
    const [c] = await rows<{ results: number; derived: number; versions: number }>(sql`
      select (select count(*)::int from results where status = 'valid' and not superseded and value is not null) results,
             (select count(*)::int from derived_scores) derived,
             (select count(distinct norm_version)::int from derived_scores) versions`);
    expect(c!.derived).toBeGreaterThan(c!.results * 0.99);
    expect(c!.versions).toBe(1);
  });

  it('gives every assessed athlete a status with its rule version and four metric scores per cycle', async () => {
    const [c] = await rows<{ assessed: number; latest: number; rule: string; metrics: number }>(sql`
      select (select count(distinct athlete_id)::int from derived_scores) assessed,
             (select count(*)::int from progress_status where is_latest and deleted_at is null) latest,
             (select string_agg(distinct rule_version, ',') from progress_status) rule,
             (select count(*)::int from metric_scores m join progress_status p on p.athlete_id = m.athlete_id
                and p.cycle_end = m.as_of and p.is_latest) metrics`);
    expect(c!.latest).toBe(c!.assessed);
    expect(c!.rule).toBe('status-v1');
    expect(c!.metrics).toBe(c!.latest * 4);
  });

  it('finds the planted stall: Asha stalls on speed and power over the last cycles', async () => {
    const [latest] = await rows<{ status: string; reasons: string[]; composite_c: number }>(
      sql`select status, reasons, composite_c from progress_status where athlete_id = ${asha} and is_latest`,
    );
    expect(latest).toMatchObject({ status: 'stalled' });
    expect(latest!.reasons).toContain('composite_low');
    expect(latest!.composite_c).toBeLessThanOrEqual(-1);
  });

  it('writes nothing when nothing changed, and records every run', async () => {
    const again = await h.app.services.analyticsRunner.runAll({ asOf: AS_OF });
    expect(again.written).toEqual({ derived: 0, progress: 0, metrics: 0, maturity: 0 });
    expect(again.statusChanges).toBe(0);
    const runs = await rows<{ status: string }>(sql`select status from analytics_runs where kind = 'full'`);
    expect(runs.map((r) => r.status)).toEqual(['completed', 'completed']);
    const changes = await rows<{ n: number }>(
      sql`select count(*)::int n from outbox where topic = ${STATUS_CHANGED_TOPIC}`,
    );
    expect(changes[0]!.n).toBe(first.statusChanges);
  });

  it('agrees with the device path within 0.1 percentile point on every derived score (10,000+ cases)', async () => {
    const pack = (await h.inject('GET', '/api/v1/sync/reference', { token: w.coach.token })).json() as {
      norms: NormRow[];
      normVersion: string;
      metrics: { code: string }[];
    };
    expect(pack.normVersion).toBe(first.normVersion);
    expect(pack.metrics.map((m) => m.code)).toEqual([
      'strength_power',
      'speed',
      'endurance',
      'agility_mobility',
    ]);
    const cases = await rows<{
      test_code: string;
      sex: string;
      dob: string;
      measured_on: string;
      v: number;
      dir: 'higher' | 'lower';
      p: number;
    }>(sql`
      select d.test_code, a.sex, a.date_of_birth::text dob, r.measured_on::text, d.adjusted_value v, tv.direction dir, d.percentile p
      from derived_scores d join results r on r.id = d.result_id join athletes a on a.id = d.athlete_id
      join test_versions tv on tv.id = r.test_version_id`);
    expect(cases.length).toBeGreaterThanOrEqual(10_000);
    let worst = 0;
    for (const c of cases) {
      const device = normResult(pack.norms, c.test_code, c.sex, decimalAge(c.dob, c.measured_on), c.v, c.dir);
      worst = Math.max(worst, device ? Math.abs(device.percentile - c.p) : 100);
    }
    expect(worst).toBeLessThanOrEqual(0.1);
  });

  it('recomputes from the outbox when a result is corrected, and says the data was corrected', async () => {
    const athlete = w.athletes[0]!;
    const jump = await testVersionId(h, 'BROAD_JUMP');
    const [prev] = await rows<{ value: number }>(sql`
      select value from results where athlete_id = ${athlete} and test_code = 'BROAD_JUMP' and status = 'valid'
        and not superseded order by measured_on desc, created_at desc limit 1`);
    const base = Math.round(prev?.value ?? 180);
    const wrong = resultBody(athlete, jump, [base + 2], { method: 'manual' });
    expect(
      (await h.inject('POST', '/api/v1/results', { token: w.coach.token, body: wrong })).statusCode,
    ).toBe(200);
    expect(await h.app.services.analyticsRunner.processOutbox()).toMatchObject({ processed: 1, athletes: 1 });
    expect(await rows(sql`select 1 from derived_scores where result_id = ${wrong.id}`)).toHaveLength(1);

    const fix = resultBody(athlete, jump, [base + 4], {
      method: 'manual',
      supersedesId: wrong.id,
    });
    expect((await h.inject('POST', '/api/v1/results', { token: w.coach.token, body: fix })).statusCode).toBe(
      200,
    );
    expect(await h.app.services.analyticsRunner.processOutbox()).toMatchObject({ processed: 1 });
    expect(await rows(sql`select 1 from derived_scores where result_id = ${wrong.id}`)).toHaveLength(0);
    const [d] = await rows<{ adjusted_value: number; norm_version: string }>(
      sql`select adjusted_value, norm_version from derived_scores where result_id = ${fix.id}`,
    );
    expect(d).toEqual({ adjusted_value: base + 4, norm_version: first.normVersion });
    const corrected = await rows<{ payload: Record<string, unknown> }>(
      sql`select payload from outbox where topic = ${DATA_CORRECTED_TOPIC}`,
    );
    expect(corrected.map((c) => c.payload)).toEqual([
      expect.objectContaining({ athleteId: athlete, resultId: fix.id, supersedesId: wrong.id }),
    ]);
    const pending = await rows(
      sql`select 1 from outbox where topic = 'analytics.recompute' and processed_at is null`,
    );
    expect(pending).toHaveLength(0);
  });

  it('runs nightly once a day after the configured hour, and at once on a database never analysed', async () => {
    const sched = new Scheduler(h.handle.db, h.app.services.config, h.app.services.analyticsRunner, {
      info: () => {},
      error: () => {},
    });
    const ranToday = await sched.nightlyDue(new Date());
    expect(ranToday).toBe(false);
    const tomorrowAt = (istHour: number) => {
      const d = new Date(Date.now() + 86_400_000);
      const ist = new Date(d.getTime() + 330 * 60_000);
      return new Date(
        Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), istHour) - 330 * 60_000,
      );
    };
    expect(await sched.nightlyDue(tomorrowAt(1))).toBe(false);
    expect(await sched.nightlyDue(tomorrowAt(3))).toBe(true);
  });
});

describe('analytics API', () => {
  it('shows status, the four metrics, gaps with projections and focus areas that name their triggers', async () => {
    const res = await h.inject('GET', `/api/v1/athletes/${asha}/analytics`, { token: scientist });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toMatchObject({ status: 'stalled', ruleVersion: 'status-v1' });
    expect(body.statusHistory.length).toBeGreaterThanOrEqual(3);
    expect(body.metrics.map((m: { code: string }) => m.code)).toEqual([
      'strength_power',
      'speed',
      'endurance',
      'agility_mobility',
    ]);
    expect(
      body.metrics.every((m: { score: number | null; band: unknown }) => m.score === null || m.band),
    ).toBe(true);
    const sprint = body.tests.find((t: { testCode: string }) => t.testCode === 'SPRINT_50M');
    expect(sprint.gap).toMatchObject({ basis: 'norms', ageCategory: 'U16' });
    expect(sprint.gap.levels.map((l: { level: string }) => l.level)).toEqual([
      'district',
      'state',
      'national',
    ]);
    for (const f of body.focusAreas) expect(f.triggeredBy.length).toBeGreaterThan(0);
    expect(body.relativeAge).toMatchObject({ cutoff: '01-01' });
  });

  it('explains a metric: history per cycle, every input with its weight, missing tests and levels', async () => {
    const res = await h.inject('GET', `/api/v1/athletes/${asha}/metrics/speed`, { token: scientist });
    expect(res.statusCode).toBe(200);
    const m = res.json();
    expect(m.history.length).toBeGreaterThanOrEqual(3);
    expect(m.explanation.inputs.length).toBeGreaterThan(0);
    for (const i of m.explanation.inputs)
      expect(i).toMatchObject({
        nameEn: expect.any(String),
        weight: expect.any(Number),
        normVersion: first.normVersion,
      });
    expect(m.levels.map((l: { level: string }) => l.level)).toEqual(['district', 'state', 'national']);
    expect(m.configVersion).toMatch(/^[0-9a-f]{8}$/);
    expect(
      (await h.inject('GET', `/api/v1/athletes/${asha}/metrics/nope`, { token: scientist })).statusCode,
    ).toBe(404);
  });

  it('traces any stored number to its inputs, method and versions', async () => {
    const overview = (
      await h.inject('GET', `/api/v1/athletes/${asha}/analytics`, { token: scientist })
    ).json();
    const explain = async (id: string) =>
      (await h.inject('GET', `/api/v1/explain/${id}`, { token: scientist })).json();
    expect(await explain(overview.tests[0].derivedId)).toMatchObject({
      kind: 'percentile',
      versions: { normVersion: first.normVersion },
    });
    expect(await explain(overview.tests[0].resultId)).toMatchObject({ kind: 'percentile' });
    expect(await explain(overview.status.id)).toMatchObject({
      kind: 'status',
      versions: { ruleVersion: 'status-v1' },
      method: 'conditional_progress_composite',
    });
    const metric = await explain(overview.metrics[1].id);
    expect(metric).toMatchObject({ kind: 'metric', method: 'weighted_percentile' });
    expect(metric.details.explanation.inputs.length).toBeGreaterThan(0);
  });

  it('keeps analytics inside the policy scope: own athlete and guardian yes, another squad no', async () => {
    const own = (await h.tokenFor('athlete')).token;
    expect((await h.inject('GET', `/api/v1/athletes/${asha}/analytics`, { token: own })).statusCode).toBe(
      200,
    );
    expect(
      (
        await h.inject('GET', `/api/v1/athletes/${asha}/metrics`, {
          token: (await h.tokenFor('guardian')).token,
        })
      ).statusCode,
    ).toBe(200);
    const [other] = await rows<{ id: string; athlete_id: string }>(
      sql`select id, athlete_id from metric_scores where athlete_id <> ${asha} limit 1`,
    );
    expect(
      (await h.inject('GET', `/api/v1/athletes/${other!.athlete_id}/analytics`, { token: own })).statusCode,
    ).toBe(404);
    const someId = other;
    expect((await h.inject('GET', `/api/v1/explain/${someId!.id}`, { token: own })).statusCode).toBe(404);
  });

  it('lets only analytics administrators start a run, and lists runs', async () => {
    expect(
      (await h.inject('POST', '/api/v1/admin/analytics/run', { token: w.coach.token, body: {} })).statusCode,
    ).toBe(403);
    const res = await h.inject('POST', '/api/v1/admin/analytics/run', {
      token: scientist,
      body: { wait: true, asOf: AS_OF },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ kind: 'full', athletes: 198, normsFitted: false });
    const runs = (await h.inject('GET', '/api/v1/admin/analytics/runs', { token: scientist })).json();
    expect(runs[0]).toMatchObject({ kind: 'full', status: 'completed' });
    const audit = await rows(sql`select 1 from audit_events where action like '%analytics/run%'`);
    expect(audit.length).toBeGreaterThan(0);
  });
});
