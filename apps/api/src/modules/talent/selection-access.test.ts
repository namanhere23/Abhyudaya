import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, ne } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let state: string, owner: string, outsider: string, eventId: string;
let divisionId: string;
beforeAll(async () => {
  h = await createHarness();
  state = (await h.tokenFor('directorate')).token;
  const own = await h.tokenFor('division_officer');
  owner = own.token;
  divisionId = own.scopeId!;
  outsider = (await h.tokenFor('division_officer', ne(s.positions.scopeId, divisionId))).token;
  const [sport] = await h.handle.db.select().from(s.sports).limit(1);
  const response = await h.inject('POST', '/api/v1/selections', {
    token: owner,
    body: {
      name: 'Scoped review',
      sportId: sport!.id,
      ageMin: 8,
      ageMax: 20,
      intake: 2,
    },
  });
  expect(response.statusCode, response.body).toBe(201);
  eventId = response.json().id;
}, 180000);
afterAll(() => h?.close());

describe('selection event access prerequisites', () => {
  it('scopes list and direct reads to the owning division, including an empty pool', async () => {
    expect((await h.inject('GET', `/api/v1/selections/${eventId}`, { token: owner })).statusCode).toBe(200);
    expect((await h.inject('GET', `/api/v1/selections/${eventId}`, { token: state })).statusCode).toBe(200);
    expect((await h.inject('GET', `/api/v1/selections/${eventId}`, { token: outsider })).statusCode).toBe(
      404,
    );
    const list = await h.inject('GET', '/api/v1/selections', { token: outsider });
    expect(list.json().some((r: { id: string }) => r.id === eventId)).toBe(false);
  });
  it('denies cross-division mutation and does not transfer scope with its creator', async () => {
    expect(
      (await h.inject('POST', `/api/v1/selections/${eventId}/pool`, { token: outsider })).statusCode,
    ).toBe(404);
    const [event] = await h.handle.db
      .select()
      .from(s.selectionEvents)
      .where(eq(s.selectionEvents.id, eventId));
    expect(event).toMatchObject({ scopeLevel: 'division', scopeId: divisionId, isDemo: true });
  });
  it('hides legacy events until state authority explicitly reconciles and audits their scope', async () => {
    const [legacy] = await h.handle.db
      .insert(s.selectionEvents)
      .values({
        name: 'Legacy',
        sportId: (await h.handle.db.select().from(s.sports).limit(1))[0]!.id,
        ageMin: 8,
        ageMax: 20,
        intake: 2,
        createdBy: (await h.app.services.tokens.verify(state)).userId,
      })
      .returning();
    const url = `/api/v1/selections/${legacy!.id}`;
    expect((await h.inject('GET', url, { token: state })).statusCode).toBe(404);
    const body = { scopeLevel: 'division', scopeId: divisionId, reason: 'Verified archived event authority' };
    expect((await h.inject('POST', url + '/reconcile-scope', { token: owner, body })).statusCode).toBe(404);
    expect((await h.inject('POST', url + '/reconcile-scope', { token: state, body })).statusCode).toBe(200);
    expect((await h.inject('GET', url, { token: owner })).statusCode).toBe(200);
    expect((await h.inject('GET', url, { token: outsider })).statusCode).toBe(404);
    expect((await h.inject('POST', url + '/reconcile-scope', { token: state, body })).statusCode).toBe(422);
    const audits = await h.handle.db
      .select()
      .from(s.auditEvents)
      .where(eq(s.auditEvents.objectId, legacy!.id));
    expect(audits.filter((a) => a.action === 'selection.scope_reconciled')).toHaveLength(1);
  });
  it('rejects malformed scope input and settings before changing the database', async () => {
    const invalid = await h.inject('POST', `/api/v1/selections/${eventId}/reconcile-scope`, {
      token: state,
      body: { scopeLevel: 'state', scopeId: divisionId, reason: 'invalid combination' },
    });
    expect(invalid.statusCode).toBe(400);
    const admin = (await h.tokenFor('mis_admin')).token;
    const res = await h.inject('PUT', '/api/v1/admin/config/selection.stress_test', {
      token: admin,
      body: { value: {}, reason: 'Invalid configuration test' },
    });
    expect(res.statusCode).toBe(400);
    expect(await h.app.services.config.get('selection.stress_test')).toMatchObject({ enabled: false });
  });
  it('rolls back scope reconciliation when the transactional audit fails', async () => {
    const [legacy] = await h.handle.db
      .insert(s.selectionEvents)
      .values({
        name: 'Rollback test',
        sportId: (await h.handle.db.select().from(s.sports).limit(1))[0]!.id,
        ageMin: 8,
        ageMax: 20,
        intake: 2,
        createdBy: (await h.app.services.tokens.verify(state)).userId,
      })
      .returning();
    const audit = vi
      .spyOn(h.app.services.audit, 'append')
      .mockRejectedValueOnce(new Error('audit unavailable'));
    try {
      expect(
        (
          await h.inject('POST', `/api/v1/selections/${legacy!.id}/reconcile-scope`, {
            token: state,
            body: { scopeLevel: 'state', scopeId: null, reason: 'Archived state event evidence' },
          })
        ).statusCode,
      ).toBe(500);
      const [saved] = await h.handle.db
        .select()
        .from(s.selectionEvents)
        .where(eq(s.selectionEvents.id, legacy!.id));
      expect(saved!.scopeLevel).toBeNull();
    } finally {
      audit.mockRestore();
    }
  });
  it('rejects invalid scope combinations at the database boundary', async () => {
    await expect(
      h.handle.db
        .update(s.selectionEvents)
        .set({ scopeLevel: null, scopeId: divisionId })
        .where(eq(s.selectionEvents.id, eventId)),
    ).rejects.toThrow();
    await expect(
      h.handle.db
        .update(s.selectionEvents)
        .set({ scopeLevel: 'state', scopeId: divisionId })
        .where(eq(s.selectionEvents.id, eventId)),
    ).rejects.toThrow();
  });
  it('rechecks panel conflicts introduced after the invitation', async () => {
    const member = await h.tokenFor('panel_member');
    await h.handle.db
      .insert(s.panelMembers)
      .values({ selectionId: eventId, userId: member.userId, expiresAt: new Date(Date.now() + 86400000) });
    expect((await h.inject('GET', `/api/v1/selections/${eventId}`, { token: member.token })).statusCode).toBe(
      200,
    );
    const [institution] = await h.handle.db
      .select()
      .from(s.institutions)
      .where(eq(s.institutions.type, 'sports_hostel'))
      .limit(1);
    const [position] = await h.handle.db
      .select()
      .from(s.positions)
      .where(eq(s.positions.id, member.positionId));
    await h.handle.db
      .insert(s.positions)
      .values({
        ...position!,
        id: undefined,
        title: 'New conflicting position',
        scopeLevel: 'institution',
        scopeId: institution!.id,
      });
    expect((await h.inject('GET', `/api/v1/selections/${eventId}`, { token: member.token })).statusCode).toBe(
      404,
    );
    expect((await h.inject('GET', '/api/v1/selections', { token: member.token })).json()).toEqual([]);
  });
  it('blocks changing trial scores or rebuilding a closed event', async () => {
    await h.handle.db
      .update(s.selectionEvents)
      .set({ status: 'closed' })
      .where(eq(s.selectionEvents.id, eventId));
    expect((await h.inject('POST', `/api/v1/selections/${eventId}/pool`, { token: owner })).statusCode).toBe(
      422,
    );
    expect(
      (
        await h.inject(
          'PUT',
          `/api/v1/selections/${eventId}/candidates/00000000-0000-4000-8000-000000000001/trial-scores`,
          {
            token: owner,
            body: { scores: { speed: 50 } },
          },
        )
      ).statusCode,
    ).toBe(422);
  });
});
