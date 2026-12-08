import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { toCsv } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';
import { institutionHead } from './fixtures.test-util';

let h: Harness;
let head: Awaited<ReturnType<typeof institutionHead>>;
/** An athlete of the head's institution with consent and an earlier plausible result to copy. */
let base: { humanId: string; athleteId: string; testCode: string; value: number; on: string };
let other: { humanId: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const HEADER = ['athlete_id', 'test_code', 'measured_on', 'attempts', 'method', 'status', 'status_reason'];
const file = (lines: string[][]) => ({
  filename: 'results.csv',
  contentBase64: Buffer.from(toCsv([HEADER, ...lines]), 'utf8').toString('base64'),
});
const dmy = (iso: string) => iso.split('-').reverse().join('-');
/** The ISO day `n` days from `iso`. */
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const post = (url: string, body: unknown, token = head.token) => h.inject('POST', url, { token, body });

beforeAll(async () => {
  h = await createHarness();
  head = await institutionHead(h);
  [base] = (await rows<typeof base>(sql`
    select a.human_id "humanId", a.id "athleteId", r.test_code "testCode", r.value, r.measured_on::text "on"
    from results r join athletes a on a.id = r.athlete_id join test_versions tv on tv.id = r.test_version_id
    where tv.attempts >= 2 and tv.methods @> '["manual"]'::jsonb and a.primary_institution_id = ${head.institutionId} and r.status = 'valid' and not r.superseded
      and r.value is not null and a.consent_purposes @> '["development_monitoring"]'::jsonb
      and r.method = 'manual'
    order by a.human_id, r.measured_on desc limit 1`)) as [typeof base];
  [other] = (await rows<typeof other>(sql`
    select human_id "humanId" from athletes where primary_institution_id <> ${head.institutionId}
    order by human_id limit 1`)) as [typeof other];
}, 240_000);
afterAll(() => h?.close());

describe('historical results import (FR-REG-09, P21-T04)', () => {
  const good = () => [
    [base.humanId, base.testCode, dmy(addDays(base.on, -1)), String(base.value), 'manual', '', ''],
    [base.humanId, base.testCode, dmy(addDays(base.on, -2)), `${base.value}; ${base.value}`, '', '', ''],
    [base.humanId, base.testCode, dmy(addDays(base.on, -3)), '', '', 'absent', ''],
  ];

  it('dry-runs with row errors in English and Hindi and writes nothing', async () => {
    const before = await rows<{ n: number }>(sql`select count(*)::int n from results where legacy`);
    const res = await post(
      '/api/v1/registry/import/results/dry-run',
      file([
        ...good(),
        ['UPA-00-999999-9', base.testCode, '01-01-2025', '5', '', '', ''],
        [base.humanId, 'NO_SUCH_TEST', '01-01-2025', '5', '', '', ''],
        [base.humanId, base.testCode, '01-01-2099', String(base.value), '', '', ''],
        [base.humanId, base.testCode, dmy(addDays(base.on, -4)), '99999', '', '', ''],
        [other.humanId, base.testCode, '01-01-2025', String(base.value), '', '', ''],
        [base.humanId, base.testCode, dmy(addDays(base.on, -5)), '', '', 'injured', ''],
      ]),
    );
    expect(res.statusCode, res.body).toBe(200);
    const r = res.json();
    expect(r).toMatchObject({ kind: 'results', total: 9, valid: 3, invalidRows: 6 });
    const codes = r.errors.map((e: { row: number; column: string; code: string }) => [
      e.row,
      e.column,
      e.code,
    ]);
    expect(codes).toEqual([
      [5, 'athlete_id', 'unknown_athlete'],
      [6, 'test_code', 'unknown_test'],
      [7, 'measured_on', 'future_date'],
      [8, 'attempts', 'implausible'],
      [9, 'athlete_id', 'unknown_athlete'], // another institution's athlete is outside the head's scope
      [10, 'status_reason', 'required'],
    ]);
    expect(r.errors[3].messageHi).toContain('अपेक्षित सीमा');
    const after = await rows<{ n: number }>(sql`select count(*)::int n from results where legacy`);
    expect(after[0]!.n).toBe(before[0]!.n);
  });

  it('commits valid rows as legacy results, queues a recompute and audits each one', async () => {
    const res = await post('/api/v1/registry/import/results/commit', {
      ...file(good()),
      acceptPartial: false,
    });
    expect(res.statusCode, res.body).toBe(200);
    const out = res.json();
    expect(out).toMatchObject({ kind: 'results', created: 3, skipped: 0 });
    const ids = out.records.map((x: { id: string }) => x.id);
    const stored = await rows<{ legacy: boolean; status: string; value: number | null }>(
      sql`select legacy, status, value from results where id in ${sql.raw(`('${ids.join("','")}')`)} order by measured_on desc`,
    );
    expect(stored).toEqual([
      { legacy: true, status: 'valid', value: base.value },
      { legacy: true, status: 'valid', value: base.value },
      { legacy: true, status: 'absent', value: null },
    ]);
    const queued = await rows<{ n: number }>(sql`
      select count(*)::int n from outbox where topic = 'analytics.recompute'
      and payload->>'resultId' in ${sql.raw(`('${ids.join("','")}')`)}`);
    expect(queued[0]!.n).toBe(3);
    const audited = await rows<{ n: number }>(sql`
      select count(*)::int n from audit_events where action = 'result.create' and (details->>'legacy')::boolean
      and object_id in ${sql.raw(`('${ids.join("','")}')`)}`);
    expect(audited[0]!.n).toBe(3);
  });

  it('reports the same file again as duplicates instead of storing it twice', async () => {
    const r = (await post('/api/v1/registry/import/results/dry-run', file(good()))).json();
    expect(r.valid).toBe(0);
    expect(r.errors.map((e: { code: string }) => e.code)).toEqual([
      'duplicate_result',
      'duplicate_result',
      'duplicate_result',
    ]);
  });

  it('is refused to roles that cannot enter results', async () => {
    const auditor = await h.tokenFor('auditor');
    expect(
      (await post('/api/v1/registry/import/results/dry-run', file(good()), auditor.token)).statusCode,
    ).toBe(403);
  });

  it('checks 2,000 rows well inside two minutes', async () => {
    const lines = Array.from({ length: 2000 }, (_, i) => [
      base.humanId,
      base.testCode,
      dmy(addDays(base.on, -10 - i)),
      String(base.value),
      '',
      '',
      '',
    ]);
    const started = Date.now();
    const r = (await post('/api/v1/registry/import/results/dry-run', file(lines))).json();
    expect(r.total).toBe(2000);
    expect(Date.now() - started).toBeLessThan(120_000);
  }, 180_000);
});
