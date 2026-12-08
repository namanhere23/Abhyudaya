import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { istToday, uuidv7 } from '@khel/core';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let athlete: string;
let coach: string;
let head: string;
let oldSquad: string;
const id = uuidv7();
const notes = {
  worked: 'Use two claps to keep the rhythm.',
  tried: 'Counting aloud distracted the athlete.',
  checkNext: 'Check the start after a warm-up.',
};
const path = () => '/api/v1/athletes/' + athlete + '/handovers';
beforeAll(async () => {
  h = await createHarness();
  const result = await h.handle.db
    .execute(sql`select a.id, a.primary_institution_id as inst, e.squad_id as squad, p.id as pos
    from athletes a join enrolments e on a.id=e.athlete_id join squad_coaches sc on sc.squad_id=e.squad_id
    join coaches c on c.id=sc.coach_id join positions p on p.holder_user_id=c.user_id
    where a.name_en='Asha Verma' and e.status='active' and e.deleted_at is null and sc.deleted_at is null and p.role='coach' and p.is_active limit 1`);
  const row = (result as { rows: { id: string; inst: string; squad: string; pos: string }[] }).rows[0]!;
  athlete = row.id;
  oldSquad = row.squad;
  coach = await h.tokenForPosition(row.pos);
  head = (await h.tokenFor('institution_head', eq(s.positions.scopeId, row.inst))).token;
}, 180000);
afterAll(async () => {
  await h?.close();
});
describe('athlete handovers', () => {
  it('keeps drafts private, publishes an immutable packet, cites a source and records one acknowledgement per reader', async () => {
    const base = path(),
      packet = base + '/' + id;
    const board = await h.inject('GET', base, { token: coach });
    expect(board.statusCode, board.body).toBe(200);
    expect(board.json().records.length).toBeGreaterThan(0);
    expect((await h.inject('PUT', packet, { token: coach, body: { version: 0, notes } })).json()).toEqual({
      id,
      version: 1,
    });
    expect((await h.inject('GET', base, { token: head })).json().packets).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id })]),
    );
    expect(
      (await h.inject('POST', packet + '/ask', { token: head, body: { question: 'What helped?' } }))
        .statusCode,
    ).toBe(404);
    expect(
      (await h.inject('POST', packet + '/publish', { token: coach, body: { version: 1 } })).statusCode,
    ).toBe(200);
    expect((await h.inject('PUT', packet, { token: coach, body: { version: 2, notes } })).statusCode).toBe(
      412,
    );
    const answer = await h.inject('POST', packet + '/ask', {
      token: head,
      body: { question: 'What helped?', lang: 'en' },
    });
    expect(answer.json()).toMatchObject({
      mode: 'local',
      matches: [{ kind: 'worked', text: notes.worked, id: id + '/worked' }],
    });
    for (const n of [0, 1])
      expect(
        (
          await h.inject('POST', packet + '/read', {
            token: head,
            body: {},
            headers: { 'idempotency-key': 'receipt-' + n },
          })
        ).statusCode,
      ).toBe(200);
    expect((await h.inject('GET', base, { token: head })).json().packets[0]).toMatchObject({
      read: true,
      readers: 1,
      mine: false,
    });
    expect((await h.inject('GET', base, { token: (await h.tokenFor('guardian')).token })).statusCode).toBe(
      403,
    );
    const nextId = uuidv7(),
      next = base + '/' + nextId;
    await h.inject('PUT', next, {
      token: head,
      body: { version: 0, notes: { worked: '', tried: '', checkNext: 'Review the middle of the race.' } },
    });
    const limited = await h.inject('POST', next + '/ask', { token: head, body: { question: 'claps' } });
    expect(limited.json().matches).toEqual([]);
    const history = await h.inject('POST', next + '/ask', {
      token: head,
      body: { question: 'claps', history: true },
    });
    expect(history.json().matches).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: id + '/worked' })]),
    );
  });
  it('rechecks permissions on transfer and consent withdrawal, including retried questions', async () => {
    const base = path(),
      own = base + '/' + uuidv7(),
      ask = own + '/ask',
      key = { 'idempotency-key': 'ask-prior-to-transfer' };
    expect((await h.inject('PUT', own, { token: coach, body: { version: 0, notes } })).statusCode).toBe(200);
    expect(
      (await h.inject('POST', own + '/publish', { token: coach, body: { version: 1 } })).statusCode,
    ).toBe(200);
    expect(
      (await h.inject('POST', ask, { token: coach, body: { question: 'What helped?' }, headers: key }))
        .statusCode,
    ).toBe(200);
    const day = istToday();
    const next = await h.handle.db
      .execute(sql`select q.id squad, q.institution_id institution, e.id enrolment, p.id pos
      from squad_coaches sc
      join squads q on q.id=sc.squad_id
      join enrolments e on e.sport_id=q.sport_id and e.athlete_id=${athlete} and e.squad_id=${oldSquad}
      join coaches c on c.id=sc.coach_id join positions p on p.holder_user_id=c.user_id
      where sc.squad_id<>${oldSquad} and sc.deleted_at is null and sc.valid_from <= ${day}
      and (sc.valid_to is null or sc.valid_to>=${day}) and p.role='coach' and p.is_active
      and not exists(select 1 from squad_coaches old where old.coach_id=c.id and old.squad_id=${oldSquad})
      and not exists(select 1 from squad_coaches old join squad_coaches other on old.coach_id=other.coach_id
        where old.squad_id=${oldSquad} and other.squad_id=sc.squad_id) limit 1`);
    const incoming = (
      next as { rows: { squad: string; institution: string; enrolment: string; pos: string }[] }
    ).rows[0]!;
    const incomingToken = await h.tokenForPosition(incoming.pos);
    expect((await h.inject('GET', base, { token: incomingToken })).statusCode).toBe(404);
    const transfer = await h.inject('POST', '/api/v1/enrolments/' + incoming.enrolment + '/change', {
      token: (await h.tokenFor('mis_admin')).token,
      body: {
        status: 'transferred',
        effectiveOn: day,
        toSquadId: incoming.squad,
        toInstitutionId: incoming.institution,
      },
    });
    expect(transfer.statusCode, transfer.body).toBe(200);
    expect((await h.inject('POST', own + '/read', { token: incomingToken, body: {} })).statusCode).toBe(200);
    expect((await h.inject('GET', base, { token: coach })).statusCode).toBe(404);
    expect(
      (await h.inject('POST', ask, { token: coach, body: { question: 'What helped?' }, headers: key }))
        .statusCode,
    ).toBe(404);
    await h.handle.db.update(s.athletes).set({ consentPurposes: [] }).where(eq(s.athletes.id, athlete));
    expect((await h.inject('GET', base, { token: incomingToken })).statusCode).toBe(422);
  });
});
