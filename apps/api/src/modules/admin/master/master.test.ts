import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { addDays, isoDate, istToday } from '@khel/core';
import { createHarness, type Harness } from '../../../test/harness';
import { MASTER_ENTITIES } from './entities';

let h: Harness;
let admin: string;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const call = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

beforeAll(async () => {
  h = await createHarness();
  admin = (await h.tokenFor('mis_admin')).token;
}, 240_000);
afterAll(() => h?.close());

describe('master-data editors (P19-T05)', () => {
  it('lists every editable table with its fields read from the schema', async () => {
    const cat = await call('GET', '/admin/master', admin);
    expect(cat.statusCode, cat.body).toBe(200);
    expect(cat.json().map((e: { key: string }) => e.key)).toEqual([...MASTER_ENTITIES]);
    for (const key of MASTER_ENTITIES) {
      const res = await call('GET', `/admin/master/${key}`, admin);
      expect(res.statusCode, `${key}: ${res.body}`).toBe(200);
      const v = res.json();
      expect(v.fields.length, key).toBeGreaterThan(0);
      expect(v.fields.some((f: { name: string }) => ['id', 'createdAt', 'isDemo'].includes(f.name))).toBe(
        false,
      );
    }
    const sports = (await call('GET', '/admin/master/sports', admin)).json();
    expect(sports.rows.length).toBeGreaterThan(0);
    expect(sports.fields.find((f: { name: string }) => f.name === 'code')).toMatchObject({
      type: 'text',
      required: true,
      immutable: true,
    });
    const events = (await call('GET', '/admin/master/sport_events', admin)).json();
    expect(events.fields.find((f: { name: string }) => f.name === 'sportId')).toMatchObject({
      type: 'ref',
      ref: 'sports',
    });
    expect(events.refs.sports.length).toBe(sports.rows.length);
  });

  it('adds and changes rows with a reason, keeps codes permanent and logs the change', async () => {
    const added = await call('POST', '/admin/master/reason_codes', admin, {
      values: {
        category: 'grievance_category',
        code: 'delay',
        labelEn: 'Delay',
        labelHi: 'देरी',
        sortOrder: 9,
      },
      reason: 'New grievance category agreed by the Directorate',
    });
    expect(added.statusCode, added.body).toBe(201);
    const id = added.json().id as string;

    // The new code is usable at once.
    const guardian = await h.tokenFor('guardian');
    expect(
      (
        await call('POST', '/grievances', guardian.token, {
          category: 'delay',
          description: 'Results are late again.',
        })
      ).statusCode,
    ).toBe(201);

    const changed = await call('PATCH', `/admin/master/reason_codes/${id}`, admin, {
      values: { labelEn: 'Delay in service' },
      reason: 'Clearer label',
    });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(changed.json()).toMatchObject({ labelEn: 'Delay in service', code: 'delay' });
    const [log] = await rows<{ details: { before: { labelEn: string }; reason: string } }>(sql`
      select details from audit_events where action = 'master.updated' and object_id = ${id}`);
    expect(log!.details.before.labelEn).toBe('Delay');
    expect(log!.details.reason).toBe('Clearer label');

    const code = await call('PATCH', `/admin/master/reason_codes/${id}`, admin, {
      values: { code: 'late' },
      reason: 'Rename the code',
    });
    expect(code.statusCode).toBe(422);
    expect(code.json().code).toBe('immutable_field');
    expect(
      (
        await call('PATCH', `/admin/master/reason_codes/${id}`, admin, {
          values: { isDemo: true },
          reason: 'Sneaky',
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await call('POST', '/admin/master/reason_codes', admin, {
          values: { category: 'x' },
          reason: 'Missing',
        })
      ).statusCode,
    ).toBe(400);
  });

  it('checks JSON documents against their grammar', async () => {
    const badge = (await call('GET', '/admin/master/badge_definitions', admin)).json().rows[0] as {
      id: string;
    };
    const bad = await call('PATCH', `/admin/master/badge_definitions/${badge.id}`, admin, {
      values: { criteria: { fact: 'xp', op: 'roughly', value: 3 } },
      reason: 'Try a bad rule',
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().code).toBe('invalid_document');
    const rule = (await call('GET', '/admin/master/focus_area_rules', admin)).json().rows[0] as {
      id: string;
    };
    expect(
      (
        await call('PATCH', `/admin/master/focus_area_rules/${rule.id}`, admin, {
          values: { condition: { not: { fact: 'a', op: '<', value: 1 } } },
          reason: 'Unsupported negation',
        })
      ).statusCode,
    ).toBe(422);
  });

  it('supersedes an effective-dated benchmark instead of overwriting it', async () => {
    const [test] = await rows<{ code: string }>(
      sql`select code from tests where active order by code limit 1`,
    );
    const created = await call('POST', '/admin/master/benchmarks', admin, {
      values: {
        testCode: test!.code,
        ageCategory: 'U16',
        sex: 'F',
        level: 'state_squad',
        levelOrder: 2,
        value: 12.5,
        unit: 'm',
        source: 'Directorate standard 2026',
      },
      reason: 'State squad entry standard',
    });
    expect(created.statusCode, created.body).toBe(201);
    const current = created.json() as { id: string; value: number; validFrom: string };
    expect(current.validFrom).toBe(istToday());
    const res = await call('PATCH', `/admin/master/benchmarks/${current.id}`, admin, {
      values: { value: current.value + 1 },
      reason: 'Revised state standard',
    });
    expect(res.statusCode, res.body).toBe(200);
    const next = res.json();
    expect(next.id).not.toBe(current.id);
    expect(next).toMatchObject({ value: current.value + 1, validFrom: istToday(), validTo: null });
    const [old] = await rows<{ value: number; validTo: string }>(
      sql`select value, valid_to::text "validTo" from benchmarks where id = ${current.id}`,
    );
    // Validity is inclusive, so the old row ends the day before: one benchmark is in force on any day.
    expect(old).toEqual({ value: current.value, validTo: isoDate(addDays(istToday(), -1)) });
    expect(
      (
        await call('PATCH', `/admin/master/benchmarks/${current.id}`, admin, {
          values: { value: 1 },
          reason: 'Again',
        })
      ).statusCode,
    ).toBe(422);
  });

  it('replaces metric weights only when they sum to 1', async () => {
    const [m] = await rows<{ metricCode: string; sportCode: string | null }>(sql`
      select metric_code "metricCode", sport_code "sportCode" from metric_test_mappings
      where valid_to is null group by metric_code, sport_code having count(*) >= 2 limit 1`);
    const tests = await rows<{ testCode: string }>(sql`
      select test_code "testCode" from metric_test_mappings
      where metric_code = ${m!.metricCode} and valid_to is null
        and sport_code is not distinct from ${m!.sportCode} order by test_code limit 2`);
    const body = (weights: number[]) => ({
      metricCode: m!.metricCode,
      sportCode: m!.sportCode,
      weights: tests.map((t, i) => ({ testCode: t.testCode, weight: weights[i] })),
      reason: 'Re-weighting after the norms review',
    });
    const off = await call('PUT', '/admin/master/metric-weights', admin, body([0.5, 0.4]));
    expect(off.statusCode).toBe(422);
    expect(off.json().code).toBe('weights_sum');

    const ok = await call('PUT', '/admin/master/metric-weights', admin, body([0.6, 0.4]));
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json().after).toHaveLength(2);
    const live = await rows<{ testCode: string; weight: number }>(sql`
      select test_code "testCode", weight from metric_test_mappings
      where metric_code = ${m!.metricCode} and sport_code is not distinct from ${m!.sportCode} and valid_to is null
      order by test_code`);
    expect(live.map((l) => l.weight)).toEqual([0.6, 0.4]);
    // On the day of the change only the new weights are in force: the old ones end the day before.
    const today = istToday();
    const inForce = await rows<{ weight: number }>(sql`
      select weight from metric_test_mappings
      where metric_code = ${m!.metricCode} and sport_code is not distinct from ${m!.sportCode}
        and valid_from <= ${today}::date and (valid_to is null or valid_to >= ${today}::date)`);
    expect(inForce.reduce((a, r) => a + r.weight, 0)).toBeCloseTo(1, 6);
    expect(
      (await call('POST', '/admin/master/metric_test_mappings', admin, { values: {}, reason: 'Direct edit' }))
        .statusCode,
    ).toBe(422);
  });

  it('is closed to roles without configuration rights', async () => {
    for (const role of ['coach', 'district_officer', 'auditor'] as const) {
      const t = (await h.tokenFor(role)).token;
      expect((await call('GET', '/admin/master', t)).statusCode, role).toBe(403);
      expect(
        (await call('POST', '/admin/master/sports', t, { values: { code: 'X' }, reason: 'Not allowed' }))
          .statusCode,
      ).toBe(403);
    }
  });
});
