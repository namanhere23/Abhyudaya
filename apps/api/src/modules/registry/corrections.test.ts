import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let guardian: { token: string; userId: string };
let athlete: { id: string; institutionId: string; dob: string; school: string | null };
let head: { token: string };
let otherHead: { token: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const call = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

beforeAll(async () => {
  h = await createHarness();
  const a = await h.tokenFor('athlete');
  [athlete] = (await rows<typeof athlete>(sql`
    select id, primary_institution_id "institutionId", date_of_birth::text dob, school
    from athletes where user_id = ${a.userId}`)) as [typeof athlete];
  guardian = await h.tokenFor(
    'guardian',
    sql`holder_user_id in (select g.user_id from guardians g where g.athlete_id = ${athlete.id})`,
  );
  head = await h.tokenFor('institution_head', sql`scope_id = ${athlete.institutionId}`);
  otherHead = await h.tokenFor('institution_head', sql`scope_id <> ${athlete.institutionId}`);
}, 240_000);
afterAll(() => h?.close());

/** A day earlier than the stored date of birth, as an ISO date. */
const dayBefore = (iso: string) => new Date(Date.parse(iso) - 86_400_000).toISOString().slice(0, 10);

describe('profile corrections approved by the institution head (FR-REG-10, P21-T07)', () => {
  let correctionId: string;

  it('lets a guardian ask; the head of the institution sees it, another head does not', async () => {
    const res = await call('POST', `/athletes/${athlete.id}/corrections`, guardian.token, {
      field: 'date_of_birth',
      newValue: dayBefore(athlete.dob),
    });
    expect(res.statusCode, res.body).toBe(201);
    correctionId = res.json().id;

    const mine = (await call('GET', '/corrections', guardian.token)).json();
    expect(mine.map((c: { id: string }) => c.id)).toContain(correctionId);

    const queue = (await call('GET', '/corrections?status=pending', head.token)).json();
    expect(queue.find((c: { id: string }) => c.id === correctionId)).toMatchObject({
      field: 'date_of_birth',
      oldValue: athlete.dob,
      newValue: dayBefore(athlete.dob),
      status: 'pending',
    });
    const elsewhere = (await call('GET', '/corrections?status=pending', otherHead.token)).json();
    expect(elsewhere.map((c: { id: string }) => c.id)).not.toContain(correctionId);
    const decided = await call('POST', `/corrections/${correctionId}/decision`, otherHead.token, {
      approve: true,
    });
    expect(decided.statusCode).toBe(404);

    const [note] = await rows<{ n: number }>(sql`
      select count(*)::int n from notifications where template = 'correction_requested'
      and user_id = (select holder_user_id from positions where role = 'institution_head'
                     and scope_id = ${athlete.institutionId} and is_active limit 1)`);
    expect(note!.n).toBeGreaterThanOrEqual(1);
  });

  it('tells the portal which fields may be corrected', async () => {
    const res = await call('GET', '/corrections/fields', guardian.token);
    expect(res.json()).toEqual([
      'name_en',
      'name_hi',
      'date_of_birth',
      'school',
      'school_class',
      'para_classification',
    ]);
  });

  it('refuses a second request for the same field while one waits, and fields not in the list', async () => {
    const again = await call('POST', `/athletes/${athlete.id}/corrections`, guardian.token, {
      field: 'date_of_birth',
      newValue: dayBefore(dayBefore(athlete.dob)),
    });
    expect(again.json()).toMatchObject({ status: 422, code: 'correction_pending' });
    const phone = await call('POST', `/athletes/${athlete.id}/corrections`, guardian.token, {
      field: 'phone',
      newValue: '9876543210',
    });
    expect(phone.json()).toMatchObject({ status: 422, code: 'field_not_correctable' });
    const bad = await call('POST', `/athletes/${athlete.id}/corrections`, guardian.token, {
      field: 'date_of_birth',
      newValue: '31-02-2012',
    });
    expect(bad.json()).toMatchObject({ status: 422, code: 'invalid_value' });
  });

  it('does not let a coach decide', async () => {
    const coach = await h.tokenFor('coach');
    expect(
      (await call('POST', `/corrections/${correctionId}/decision`, coach.token, { approve: true }))
        .statusCode,
    ).toBe(403);
  });

  it('applies an approved correction, audits it three times and queues a recompute', async () => {
    const res = await call('POST', `/corrections/${correctionId}/decision`, head.token, { approve: true });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual({ id: correctionId, status: 'approved' });

    const [a] = await rows<{ dob: string }>(
      sql`select date_of_birth::text dob from athletes where id = ${athlete.id}`,
    );
    expect(a!.dob).toBe(dayBefore(athlete.dob));
    const audit = await rows<{ action: string }>(sql`
      select action from audit_events where object_id = ${athlete.id}
      and action in ('correction.requested', 'correction.approved', 'athlete.update') order by seq`);
    expect(audit.map((x) => x.action)).toEqual([
      'correction.requested',
      'athlete.update',
      'correction.approved',
    ]);
    const [queued] = await rows<{ n: number }>(sql`
      select count(*)::int n from outbox where topic = 'analytics.recompute'
      and payload->>'athleteId' = ${athlete.id} and payload->>'resultId' is null`);
    expect(queued!.n).toBe(1);
    const [told] = await rows<{ n: number }>(sql`
      select count(*)::int n from notifications where template = 'correction_approved' and channel = 'in_app' and user_id = ${guardian.userId}`);
    expect(told!.n).toBe(1);

    const twice = await call('POST', `/corrections/${correctionId}/decision`, head.token, { approve: true });
    expect(twice.json()).toMatchObject({ status: 422, code: 'already_decided' });
  });

  it('refuses a correction whose field was edited after the request', async () => {
    const asked = await call('POST', `/athletes/${athlete.id}/corrections`, guardian.token, {
      field: 'school',
      newValue: 'Government Inter College, Sector 12',
    });
    expect(asked.statusCode, asked.body).toBe(201);
    await h.handle.db.execute(sql`update athletes set school = 'Edited meanwhile' where id = ${athlete.id}`);
    const res = await call('POST', `/corrections/${asked.json().id}/decision`, head.token, { approve: true });
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('stale_correction');

    const noReason = await call('POST', `/corrections/${asked.json().id}/decision`, head.token, {
      approve: false,
    });
    expect(noReason.json()).toMatchObject({ status: 422, code: 'reason_required' });
    const rejected = await call('POST', `/corrections/${asked.json().id}/decision`, head.token, {
      approve: false,
      reason: 'The school was updated by the institution; ask again if it is still wrong',
    });
    expect(rejected.json()).toMatchObject({ status: 'rejected' });
  });
});
