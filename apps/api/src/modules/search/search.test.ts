import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => h?.close());

type Hits = { athletes: { humanId: string; nameEn: string }[]; coaches: { nameEn: string }[] };
const search = async (token: string, q: string) => {
  const res = await h.inject('GET', `/api/v1/search?q=${encodeURIComponent(q)}`, { token });
  expect(res.statusCode).toBe(200);
  return res.json() as Hits;
};

describe('GET /search', () => {
  it('finds an athlete by English name, Hindi name and permanent ID', async () => {
    const dir = await h.tokenFor('directorate');
    const [asha] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.nameEn, 'Asha Verma'));
    expect((await search(dir.token, 'asha ver')).athletes.map((a) => a.nameEn)).toContain('Asha Verma');
    expect((await search(dir.token, 'आशा')).athletes.map((a) => a.nameEn)).toContain('Asha Verma');
    expect((await search(dir.token, asha!.humanId.toLowerCase())).athletes[0]?.humanId).toBe(asha!.humanId);
  });

  it('only returns records in the caller’s scope', async () => {
    const [asha] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.nameEn, 'Asha Verma'));
    const [inst] = await h.handle.db
      .select()
      .from(s.institutions)
      .where(eq(s.institutions.id, asha!.primaryInstitutionId!));
    const other = await h.tokenFor('district_officer', sql`${s.positions.scopeId} <> ${inst!.districtId}`);
    expect((await search(other.token, 'Asha Verma')).athletes).toHaveLength(0);
    const own = await h.tokenFor('district_officer', eq(s.positions.scopeId, inst!.districtId));
    expect((await search(own.token, 'Asha Verma')).athletes).toHaveLength(1);
  });

  it('an athlete finds only their own record and no coaches; short queries are rejected', async () => {
    const athlete = await h.tokenFor('athlete');
    const [self] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.userId, athlete.userId));
    const others = await h.handle.db
      .select()
      .from(s.athletes)
      .where(sql`${s.athletes.id} <> ${self!.id}`)
      .limit(1);
    expect((await search(athlete.token, self!.humanId)).athletes.map((a) => a.humanId)).toEqual([
      self!.humanId,
    ]);
    const r = await search(athlete.token, others[0]!.humanId);
    expect(r.athletes).toHaveLength(0);
    expect(r.coaches).toHaveLength(0);
    const dir = await h.tokenFor('directorate');
    expect((await h.inject('GET', '/api/v1/search?q=a', { token: dir.token })).statusCode).toBe(400);
    expect((await h.inject('GET', '/api/v1/search?q=asha')).statusCode).toBe(401);
  });
});
