import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../test/harness';
import { auditHash, GENESIS_HASH } from './audit';

let h: Harness;
let mis: string;
let auditor: string;
let coach: string;
beforeAll(async () => {
  h = await createHarness();
  mis = (await h.tokenFor('mis_admin')).token;
  auditor = (await h.tokenFor('auditor')).token;
  coach = (await h.tokenFor('coach')).token;
});
afterAll(() => h.close());

const count = async (q: ReturnType<typeof sql>) => {
  const res = await h.handle.db.execute(q);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return Number((res as any).rows[0].n);
};

describe('configuration service and admin routes', () => {
  it('changes a setting with a reason, bumps its version and logs the change', async () => {
    const res = await h.inject('PUT', '/api/v1/admin/config/auth.web_idle_minutes', {
      token: mis,
      body: { value: 20, reason: 'Shared terminals at stadiums', expectedVersion: 1 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ key: 'auth.web_idle_minutes', value: 20, version: 2 });
    expect(await h.app.services.config.getNumber('auth.web_idle_minutes')).toBe(20);
    const history = await h.inject('GET', '/api/v1/admin/config/auth.web_idle_minutes/history', {
      token: mis,
    });
    expect(history.json()).toHaveLength(1);
    expect(history.json()[0]).toMatchObject({
      oldValue: 30,
      newValue: 20,
      reason: 'Shared terminals at stadiums',
    });
    const audit = await h.handle.db
      .select()
      .from(s.auditEvents)
      .where(eq(s.auditEvents.action, 'config.changed'));
    expect(audit.at(-1)).toMatchObject({ objectType: 'config', objectId: 'auth.web_idle_minutes' });
  });

  it('rejects stale versions, type changes, missing reasons and unauthorised roles', async () => {
    expect(
      (
        await h.inject('PUT', '/api/v1/admin/config/auth.web_idle_minutes', {
          token: mis,
          body: { value: 25, reason: 'again please', expectedVersion: 1 },
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await h.inject('PUT', '/api/v1/admin/config/auth.web_idle_minutes', {
          token: mis,
          body: { value: 'thirty', reason: 'wrong type' },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await h.inject('PUT', '/api/v1/admin/config/auth.web_idle_minutes', {
          token: mis,
          body: { value: 25 },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await h.inject('PUT', '/api/v1/admin/config/no.such.key', {
          token: mis,
          body: { value: 1, reason: 'does not exist' },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await h.inject('PUT', '/api/v1/admin/config/auth.web_idle_minutes', {
          token: coach,
          body: { value: 25, reason: 'not allowed' },
        })
      ).statusCode,
    ).toBe(403);
    const list = await h.inject('GET', '/api/v1/admin/config?category=alerts', { token: mis });
    expect(list.json().every((e: { category: string }) => e.category === 'alerts')).toBe(true);
  });

  it('a missing setting is an error, never a silent code default', async () => {
    await expect(h.app.services.config.get('nope.missing')).rejects.toThrow(/Missing configuration/);
  });
});

describe('audit chain (FR-ADM-03)', () => {
  it('hashes each event over the previous one and verifies the whole chain', async () => {
    const events = await h.handle.db.select().from(s.auditEvents).orderBy(s.auditEvents.seq);
    expect(events.length).toBeGreaterThan(3);
    expect(events[0]!.prevHash).toBe(GENESIS_HASH);
    for (let i = 1; i < events.length; i++) expect(events[i]!.prevHash).toBe(events[i - 1]!.hash);
    expect(auditHash({ ...events[1]!, details: events[1]!.details as Record<string, unknown> })).toBe(
      events[1]!.hash,
    );

    const res = await h.inject('GET', '/api/v1/admin/audit/verify', { token: auditor });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, brokenAtSeq: null });
    expect((await h.inject('GET', '/api/v1/admin/audit/verify', { token: coach })).statusCode).toBe(403);
  });

  it('records sensitive reads and lets auditors search', async () => {
    const res = await h.inject('GET', '/api/v1/admin/audit?objectType=config', { token: auditor });
    expect(res.statusCode).toBe(200);
    expect(res.json().length).toBeGreaterThan(0);
    const views = await h.handle.db
      .select()
      .from(s.auditEvents)
      .where(eq(s.auditEvents.action, 'audit.searched'));
    expect(views.length).toBeGreaterThan(0);
  });

  it('serialises concurrent appends into one unbroken chain', async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        h.app.services.audit.append({ action: 'test.concurrent', objectType: 'test', objectId: String(i) }),
      ),
    );
    expect((await h.app.services.audit.verify()).ok).toBe(true);
  });

  it('detects an edited event and a deleted event', async () => {
    const [mid] = await h.handle.db
      .select()
      .from(s.auditEvents)
      .orderBy(s.auditEvents.seq)
      .offset(2)
      .limit(1);
    await h.handle.db.execute(
      sql`update audit_events set action = 'auth.nothing_to_see' where seq = ${mid!.seq}`,
    );
    let result = await h.app.services.audit.verify();
    expect(result).toMatchObject({ ok: false, brokenAtSeq: mid!.seq, reason: 'event content was changed' });
    await h.handle.db.execute(sql`update audit_events set action = ${mid!.action} where seq = ${mid!.seq}`);
    expect((await h.app.services.audit.verify()).ok).toBe(true);

    await h.handle.db.execute(sql`delete from audit_events where seq = ${mid!.seq}`);
    result = await h.app.services.audit.verify();
    expect(result.ok).toBe(false);
    expect(result.brokenAtSeq).toBeGreaterThan(mid!.seq);
    expect(result.reason).toBe('link to previous event does not match');
  });
});

describe('idempotency keys and ETags', () => {
  it('replays the first response for a retried POST and creates the record once', async () => {
    const [district] = await h.handle.db.select().from(s.districts).where(eq(s.districts.code, 'UP-AGR'));
    const body = {
      displayName: 'Agra DSO',
      phone: '9555512345',
      role: 'district_officer',
      scopeLevel: 'district',
      scopeId: district!.id,
      title: 'District Sports Officer, Agra',
      requiresOtp: true,
    };
    const headers = { 'idempotency-key': 'create-agra-dso-0001' };
    const first = await h.inject('POST', '/api/v1/users', { token: mis, body, headers });
    expect(first.statusCode).toBe(201);
    const retry = await h.inject('POST', '/api/v1/users', { token: mis, body, headers });
    expect(retry.statusCode).toBe(201);
    expect(retry.headers['idempotent-replay']).toBe('true');
    expect(retry.json()).toEqual(first.json());
    expect(await count(sql`select count(*)::int as n from users where phone = '9555512345'`)).toBe(1);

    const other = await h.inject('POST', '/api/v1/auth/switch-position', {
      token: mis,
      body: { positionId: first.json().positionId },
      headers,
    });
    expect(other.statusCode).toBe(409);
  });

  it('answers 304 when the client already has the current version', async () => {
    const first = await h.inject('GET', '/api/v1/me', { token: coach });
    const etag = first.headers.etag as string;
    expect(etag).toMatch(/^W\/"/);
    const again = await h.inject('GET', '/api/v1/me', { token: coach, headers: { 'if-none-match': etag } });
    expect(again.statusCode).toBe(304);
    expect(again.body).toBe('');
  });
});

describe('user and position administration (FR-ADM-01)', () => {
  it('applies the configured language to new accounts and preserves an explicit choice', async () => {
    const key = 'ui.default_language';
    const put = (value: string) =>
      h.inject('PUT', `/api/v1/admin/config/${key}`, {
        token: mis,
        body: { value, reason: 'Language pilot' },
      });
    const before = await h.app.services.config.get<string>(key);
    try {
      expect((await put('hi')).statusCode).toBe(200);
      expect((await put('unknown')).statusCode).toBe(400);
      for (const [i, preferredLang] of [undefined, 'en'].entries()) {
        const created = await h.inject('POST', '/api/v1/users', {
          token: mis,
          body: {
            displayName: 'Language test',
            phone: `955559900${i}`,
            preferredLang,
            role: 'directorate',
            scopeLevel: 'state',
            scopeId: null,
            title: 'Director',
          },
        });
        expect(created.statusCode, created.body).toBe(201);
        const token = await h.tokenForPosition(created.json().positionId);
        expect((await h.inject('GET', '/api/v1/me', { token })).json().user.preferredLang).toBe(
          preferredLang ?? 'hi',
        );
      }
    } finally {
      await put(before);
    }
  });

  it('lets a district officer create positions in their own district only', async () => {
    const lko = await h.tokenFor(
      'district_officer',
      sql`${s.positions.scopeId} = (select id from districts where code = 'UP-LKO')`,
    );
    const [own] = await h.handle.db
      .execute(
        sql`select i.id from institutions i join districts d on d.id = i.district_id where d.code = 'UP-LKO' limit 1`,
      )
      .then((r) => (r as unknown as { rows: { id: string }[] }).rows);
    const [other] = await h.handle.db
      .execute(
        sql`select i.id from institutions i join districts d on d.id = i.district_id where d.code = 'UP-VNS' limit 1`,
      )
      .then((r) => (r as unknown as { rows: { id: string }[] }).rows);
    const make = (scopeId: string, phone: string, role = 'coach', scopeLevel = 'institution') =>
      h.inject('POST', '/api/v1/users', {
        token: lko.token,
        body: { displayName: 'New Coach', phone, role, scopeLevel, scopeId, title: 'Coach (Athletics)' },
      });
    expect((await make(own!.id, '9555520001')).statusCode).toBe(201);
    expect((await make(other!.id, '9555520002')).statusCode).toBe(404);
    expect((await make(lko.scopeId!, '9555520003', 'district_officer', 'district')).statusCode).toBe(403);
    expect(
      (
        await h.inject('POST', '/api/v1/users', {
          token: lko.token,
          body: {
            displayName: 'Director X',
            phone: '9555520004',
            role: 'directorate',
            scopeLevel: 'state',
            scopeId: null,
            title: 'Director',
          },
        })
      ).statusCode,
    ).toBe(403);
    expect((await make(own!.id, '9555520005', 'athlete', 'self')).statusCode).toBe(400);

    const list = await h.inject('GET', '/api/v1/users/positions', { token: lko.token });
    expect(list.statusCode).toBe(200);
    const levels = new Set(list.json().map((p: { scopeLevel: string }) => p.scopeLevel));
    expect(levels.has('state')).toBe(false);
    expect(list.json().some((p: { scopeId: string }) => p.scopeId === other!.id)).toBe(false);
  });

  it('transfers a position to a new holder and ends the previous holder’s sessions', async () => {
    const dso = await h.tokenFor(
      'district_officer',
      sql`${s.positions.scopeId} = (select id from districts where code = 'UP-VNS')`,
    );
    const session = await h.app.services.auth.startSession(
      (await h.handle.db.select().from(s.users).where(eq(s.users.id, dso.userId)))[0]!,
      dso.positionId,
      null,
      {},
      'test',
    );
    const [successor] = await h.handle.db
      .insert(s.users)
      .values({ displayName: 'Successor DSO', phone: '9555530001' })
      .returning();
    const openCase = async (state: string) => {
      const [c] = await h.handle.db
        .insert(s.cases)
        .values({
          alertId: dso.positionId,
          type: `transfer_test_${state}`,
          subjectType: 'institution',
          subjectId: dso.positionId,
          severity: 'watch',
          ownerUserId: dso.userId,
          ownerPositionId: dso.positionId,
          ownerRole: 'district_officer',
          state: state as 'new',
          deadlineAt: new Date(Date.now() + 86_400_000),
        })
        .returning({ id: s.cases.id });
      return c!.id;
    };
    const open = await openCase('acknowledged');
    const closed = await openCase('resolved');
    const res = await h.inject('POST', `/api/v1/users/positions/${dso.positionId}/transfer`, {
      token: mis,
      body: { userId: successor!.id },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ previousHolderUserId: dso.userId, holderUserId: successor!.id });
    const owners = await h.handle.db
      .select({ id: s.cases.id, owner: s.cases.ownerUserId })
      .from(s.cases)
      .where(eq(s.cases.ownerPositionId, dso.positionId));
    expect(owners.find((c) => c.id === open)!.owner).toBe(successor!.id);
    expect(owners.find((c) => c.id === closed)!.owner).toBe(dso.userId);
    expect(
      (await h.inject('POST', '/api/v1/auth/refresh', { body: { refreshToken: session.refreshToken } }))
        .statusCode,
    ).toBe(401);
  });
});
