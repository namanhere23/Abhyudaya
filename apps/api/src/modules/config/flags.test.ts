import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let admin: string;
let head: string;
let athleteId: string;
let institutionId: string;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const call = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

beforeAll(async () => {
  h = await createHarness();
  admin = (await h.tokenFor('mis_admin')).token;
  const a = await h.tokenFor('athlete');
  const [row] = await rows<{ id: string; inst: string }>(
    sql`select id, primary_institution_id inst from athletes where user_id = ${a.userId}`,
  );
  ({ id: athleteId, inst: institutionId } = row!);
  await h.handle.db.execute(
    sql`update athletes set consent_purposes = '["development_monitoring","video"]'::jsonb where id = ${athleteId}`,
  );
  head = (await h.tokenFor('institution_head', sql`scope_id = ${institutionId}`)).token;
}, 240_000);
afterAll(() => h?.close());

describe('feature flags per institution (P19-T05)', () => {
  it('turns video measurement off for one institution, logs why, and capture stops there', async () => {
    const list = await call('GET', '/admin/flags', admin);
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json().find((f: { key: string }) => f.key === 'video_measurement')).toMatchObject({
      default: true,
      overrides: [],
    });

    const off = await call('PUT', `/admin/flags/video_measurement/institutions/${institutionId}`, admin, {
      value: false,
      reason: 'Camera kit not yet delivered',
    });
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json()).toMatchObject({ value: false, effective: false });
    const [log] = await rows<{ reason: string; newValue: boolean }>(sql`
      select reason, new_value "newValue" from config_changes where key = ${`feature.video_measurement@${institutionId}`}`);
    expect(log).toEqual({ reason: 'Camera kit not yet delivered', newValue: false });

    const blocked = await call('POST', `/athletes/${athleteId}/videos`, head, {
      testCode: 'CMJ_VIDEO',
      frameRate: 240,
    });
    expect(blocked.statusCode).toBe(422);
    expect(blocked.json().code).toBe('feature_off');

    const back = await call('PUT', `/admin/flags/video_measurement/institutions/${institutionId}`, admin, {
      value: null,
      reason: 'Kit delivered; back to the state default',
    });
    expect(back.json()).toMatchObject({ value: null, effective: true });
    expect(
      (await call('POST', `/athletes/${athleteId}/videos`, head, { testCode: 'CMJ_VIDEO', frameRate: 240 }))
        .statusCode,
    ).toBe(201);

    expect(
      (
        await call('PUT', `/admin/flags/no_such_feature/institutions/${institutionId}`, admin, {
          value: true,
          reason: 'Unknown flag',
        })
      ).statusCode,
    ).toBe(404);
    expect((await call('GET', '/admin/flags', head)).statusCode).toBe(403);
  });
});
