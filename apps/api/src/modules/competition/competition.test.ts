import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { uuidv7, type SheetRow } from '@khel/core';
import { ExtractionError, type SheetExtractor } from '../../adapters/sheet-extractor';
import { createHarness, type Harness } from '../../test/harness';

/** A deterministic stand-in for the AI reader: "photos" decode to whatever rows the test queued. */
class FakeExtractor implements SheetExtractor {
  readonly name = 'fake';
  next: SheetRow[] | ExtractionError = [];
  async extract() {
    if (this.next instanceof ExtractionError) throw this.next;
    return this.next;
  }
}

let h: Harness;
const fake = new FakeExtractor();
let coach: string;
let outsider: string;
let district: string;
let otherDistrict: string;
let directorate: string;
let scientist: string;
let asha: { id: string; dob: string; sportId: string; districtId: string; nameEn: string };
let mate: { id: string; nameEn: string; dob: string };
let eventId: string;
let foreignEventId: string;
let approved: string;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const b64 = (text: string) => Buffer.from(text).toString('base64');
const result = (over: Record<string, unknown> = {}) => ({
  id: uuidv7(),
  competitionId: approved,
  athleteId: asha.id,
  eventId,
  ageCategory: 'U18',
  performance: 12.9,
  rank: 2,
  ...over,
});
const comp = (over: Record<string, unknown> = {}) => ({
  name: 'Lucknow Sprint Meet',
  level: 'district',
  sportId: asha.sportId,
  ageCategories: ['U16', 'U18'],
  startOn: '2026-11-20',
  endOn: '2026-11-21',
  districtId: asha.districtId,
  ...over,
});

beforeAll(async () => {
  h = await createHarness({ adapters: { sheetExtractor: fake } });
  asha = (
    await rows<typeof asha>(sql`
    select a.id, a.date_of_birth "dob", a.primary_sport_id "sportId", i.district_id "districtId", a.name_en "nameEn"
    from athletes a join institutions i on i.id = a.primary_institution_id where a.name_en = 'Asha Verma'`)
  )[0]!;
  const [c] = await rows<{ positionId: string; squadId: string }>(sql`
    select p.id "positionId", sc.squad_id "squadId" from enrolments e
    join squad_coaches sc on sc.squad_id = e.squad_id and sc.deleted_at is null
    join coaches c on c.id = sc.coach_id
    join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
    where e.athlete_id = ${asha.id} and e.status = 'active' limit 1`);
  coach = await h.tokenForPosition(c!.positionId);
  mate = (
    await rows<typeof mate>(sql`
    select a.id, a.name_en "nameEn", a.date_of_birth "dob" from enrolments e join athletes a on a.id = e.athlete_id
    where e.squad_id = ${c!.squadId} and e.athlete_id <> ${asha.id} and e.status = 'active' limit 1`)
  )[0]!;
  const [o] = await rows<{ positionId: string }>(sql`
    select p.id "positionId" from positions p join coaches c on c.user_id = p.holder_user_id
    where p.role = 'coach' and p.is_active and not exists (
      select 1 from squad_coaches sc join enrolments e on e.squad_id = sc.squad_id
      where sc.coach_id = c.id and e.athlete_id = ${asha.id}) limit 1`);
  outsider = await h.tokenForPosition(o!.positionId);
  district = (await h.tokenFor('district_officer', sql`scope_id = ${asha.districtId}`)).token;
  otherDistrict = (await h.tokenFor('district_officer', sql`scope_id <> ${asha.districtId}`)).token;
  directorate = (await h.tokenFor('directorate')).token;
  scientist = (await h.tokenFor('sports_scientist')).token;
  [{ id: eventId }] = (await rows<{ id: string }>(
    sql`select id from sport_events where sport_id = ${asha.sportId} and code = 'ATH_100M'`,
  )) as [{ id: string }];
  [{ id: foreignEventId }] = (await rows<{ id: string }>(
    sql`select id from sport_events where sport_id <> ${asha.sportId} limit 1`,
  )) as [{ id: string }];
  const res = await h.inject('POST', '/api/v1/competitions', { token: district, body: comp() });
  approved = res.json().id;
}, 300_000);
afterAll(async () => h.close());

describe('competition calendar', () => {
  it('lists the demo calendar and approves at once for an approver in scope', async () => {
    const list = await h.inject('GET', '/api/v1/competitions?status=approved', { token: coach });
    expect(list.statusCode).toBe(200);
    expect(list.json().length).toBeGreaterThan(1);
    const got = await h.inject('GET', `/api/v1/competitions/${approved}`, { token: coach });
    expect(got.json()).toMatchObject({ status: 'approved', canDecide: false, sportId: asha.sportId });
  });

  it('takes a coach’s proposal to the district officer in scope, and only there', async () => {
    const res = await h.inject('POST', '/api/v1/competitions', {
      token: coach,
      body: comp({ name: 'Inter-school Meet' }),
    });
    expect(res.statusCode).toBe(201);
    const { id, status } = res.json();
    expect(status).toBe('proposed');
    expect((await h.inject('GET', `/api/v1/competitions/${id}`, { token: outsider })).statusCode).toBe(404);
    expect((await h.inject('GET', `/api/v1/competitions/${id}`, { token: otherDistrict })).statusCode).toBe(
      404,
    );
    expect((await h.inject('GET', `/api/v1/competitions/${id}`, { token: district })).json().canDecide).toBe(
      true,
    );
    const decide = (token: string) =>
      h.inject('POST', `/api/v1/competitions/${id}/decision`, { token, body: { decision: 'approved' } });
    expect((await decide(coach)).statusCode).toBe(403);
    expect((await decide(district)).json().status).toBe('approved');
    expect((await decide(district)).statusCode).toBe(422);
  });

  it('leaves a state competition to the Directorate', async () => {
    const res = await h.inject('POST', '/api/v1/competitions', {
      token: district,
      body: comp({ name: 'UP State Junior Athletics', level: 'state', districtId: null }),
    });
    expect(res.json().status).toBe('proposed');
    const id = res.json().id;
    const asDistrict = await h.inject('POST', `/api/v1/competitions/${id}/decision`, {
      token: district,
      body: { decision: 'approved' },
    });
    expect(asDistrict.statusCode).toBe(403);
    const asState = await h.inject('POST', `/api/v1/competitions/${id}/decision`, {
      token: directorate,
      body: { decision: 'approved' },
    });
    expect(asState.json().status).toBe('approved');
  });

  it('asks which district holds a district competition', async () => {
    const res = await h.inject('POST', '/api/v1/competitions', {
      token: coach,
      body: comp({ districtId: null }),
    });
    expect(res.statusCode).toBe(422);
  });
});

describe('competition results', () => {
  it('records a result with a percentile among same-event, same-category, same-sex results', async () => {
    const res = await h.inject('POST', `/api/v1/competitions/${approved}/results`, {
      token: coach,
      body: result(),
    });
    expect(res.statusCode, res.body).toBe(201);
    const saved = res.json();
    expect(saved.verification).toBe('unverified');
    expect(saved.normalised).toMatchObject({ method: 'percentile_in_category' });
    expect(saved.normalised.groupSize).toBeGreaterThanOrEqual(5);
    expect(saved.normalised.percentile).toBeGreaterThan(0);
    expect(saved.normalised.points).toBeNull();
    const list = await h.inject('GET', `/api/v1/competitions/${approved}/results`, { token: coach });
    expect(list.json()).toEqual([
      expect.objectContaining({ athleteId: asha.id, unit: 's', weight: 0.25, eventCode: 'ATH_100M' }),
    ]);
  });

  it('refuses out-of-scope athletes, foreign events, other categories and unapproved competitions', async () => {
    const post = (token: string, body: Record<string, unknown>, id = approved) =>
      h.inject('POST', `/api/v1/competitions/${id}/results`, {
        token,
        body: { ...result(), competitionId: id, ...body },
      });
    expect((await post(outsider, {})).statusCode).toBe(404);
    expect((await post(coach, { eventId: foreignEventId })).json().code).toBe('event_not_in_sport');
    expect((await post(coach, { ageCategory: 'U12' })).json().code).toBe('age_category');
    expect((await post(coach, { performance: null, rank: null })).statusCode).toBe(400);
    const proposed = await h.inject('POST', '/api/v1/competitions', {
      token: coach,
      body: comp({ name: 'Pending meet' }),
    });
    expect((await post(coach, {}, proposed.json().id)).json().code).toBe('competition_not_approved');
  });

  it('corrects by appending: the old row is superseded and leaves the list', async () => {
    const first = result({ athleteId: mate.id, performance: 13.4 });
    await h.inject('POST', `/api/v1/competitions/${approved}/results`, { token: coach, body: first });
    const again = await h.inject('POST', `/api/v1/competitions/${approved}/results`, {
      token: coach,
      body: first,
    });
    expect(again.statusCode).toBe(201); // a replay of the same id is accepted once more, unchanged
    const fix = await h.inject('POST', `/api/v1/competitions/${approved}/results`, {
      token: coach,
      body: result({ athleteId: mate.id, performance: 13.2, supersedesId: first.id }),
    });
    expect(fix.statusCode).toBe(201);
    const twice = await h.inject('POST', `/api/v1/competitions/${approved}/results`, {
      token: coach,
      body: result({ athleteId: mate.id, performance: 13.1, supersedesId: first.id }),
    });
    expect(twice.json().code).toBe('already_corrected');
    const list = (await h.inject('GET', `/api/v1/competitions/${approved}/results`, { token: coach })).json();
    expect(
      list
        .filter((x: { athleteId: string }) => x.athleteId === mate.id)
        .map((x: { performance: number }) => x.performance),
    ).toEqual([13.2]);
    const [old] = await rows<{ superseded: number }>(
      sql`select superseded from competition_results where id = ${first.id}`,
    );
    expect(old!.superseded).toBe(1);
  });

  it('saves a grid all-or-nothing and names the failing row', async () => {
    const before = await rows<{ n: number }>(
      sql`select count(*)::int n from competition_results where competition_id = ${approved}`,
    );
    const bad = await h.inject('POST', `/api/v1/competitions/${approved}/results/batch`, {
      token: coach,
      body: {
        results: [
          result({ athleteId: mate.id, rank: 1, performance: null }),
          result({ eventId: foreignEventId }),
        ],
      },
    });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().detail).toMatch(/^Row 2:/);
    const after = await rows<{ n: number }>(
      sql`select count(*)::int n from competition_results where competition_id = ${approved}`,
    );
    expect(after[0]!.n).toBe(before[0]!.n);
  });
});

describe('verification', () => {
  it('queues unverified results for the district, verifies singly and in bulk, and skips decided ones', async () => {
    const queue = await h.inject('GET', '/api/v1/competition-results/queue', { token: district });
    expect(queue.statusCode).toBe(200);
    const mine = queue.json().filter((x: { competitionId: string }) => x.competitionId === approved);
    expect(mine.length).toBeGreaterThanOrEqual(2);
    expect(
      (
        await h.inject('POST', `/api/v1/competition-results/${mine[0].id}/verification`, {
          token: coach,
          body: { decision: 'verified' },
        })
      ).statusCode,
    ).toBe(403);
    const one = await h.inject('POST', `/api/v1/competition-results/${mine[0].id}/verification`, {
      token: district,
      body: { decision: 'verified' },
    });
    expect(one.json().verified).toBe(1);
    const bulk = await h.inject('POST', '/api/v1/competition-results/verification', {
      token: district,
      body: { decision: 'verified', ids: mine.map((x: { id: string }) => x.id) },
    });
    expect(bulk.json().verified).toBe(mine.length - 1);
    expect(bulk.json().results[0]).toMatchObject({ status: 'skipped', reason: 'already_decided' });
    const list = (await h.inject('GET', `/api/v1/competitions/${approved}/results`, { token: coach })).json();
    expect(
      list.every(
        (x: { verification: string; weight: number }) => x.verification === 'verified' && x.weight === 1,
      ),
    ).toBe(true);
  });

  it('keeps state-level results for the Directorate', async () => {
    const st = await h.inject('POST', '/api/v1/competitions', {
      token: directorate,
      body: comp({ name: 'UP State Open', level: 'state', districtId: null }),
    });
    const r = result({ competitionId: st.json().id });
    expect(
      (await h.inject('POST', `/api/v1/competitions/${st.json().id}/results`, { token: coach, body: r }))
        .statusCode,
    ).toBe(201);
    const queue = (await h.inject('GET', '/api/v1/competition-results/queue', { token: district })).json();
    expect(queue.some((x: { id: string }) => x.id === r.id)).toBe(false);
    const byDistrict = await h.inject('POST', `/api/v1/competition-results/${r.id}/verification`, {
      token: district,
      body: { decision: 'verified' },
    });
    expect(byDistrict.statusCode).toBe(403);
    const byState = await h.inject('POST', `/api/v1/competition-results/${r.id}/verification`, {
      token: directorate,
      body: { decision: 'rejected', note: 'Not on the official sheet' },
    });
    expect(byState.json().verified).toBe(1);
  });

  it('attaches evidence and serves it back', async () => {
    const r = result({ athleteId: mate.id, eventId, ageCategory: 'U16', performance: 14 });
    await h.inject('POST', `/api/v1/competitions/${approved}/results`, { token: coach, body: r });
    const up = await h.inject('POST', `/api/v1/competition-results/${r.id}/evidence`, {
      token: coach,
      body: { fileName: 'cert.png', mimeType: 'image/png', dataBase64: b64('png-bytes') },
    });
    expect(up.statusCode, up.body).toBe(200);
    const file = await h.inject('GET', `/api/v1/competition-results/${r.id}/evidence`, { token: district });
    expect(file.statusCode).toBe(200);
    expect(file.body).toBe('png-bytes');
    const [row] = await rows<{ verification: string }>(
      sql`select verification from competition_results where id = ${r.id}`,
    );
    expect(row!.verification).toBe('evidence_attached');
  });
});

describe('bouts and ratings', () => {
  it('records both sides of a bout and rebuilds Glicko-2 ratings', async () => {
    const [w1, w2] = await rows<{ id: string; sportId: string }>(sql`
      select a.id, a.primary_sport_id "sportId" from athletes a join sports s on s.id = a.primary_sport_id
      where s.head_to_head and a.status = 'active' order by a.human_id limit 2`);
    const bout = {
      id: uuidv7(),
      athleteId: w1!.id,
      opponentAthleteId: w2!.id,
      outcome: 'win',
      score: '7-2',
      boutDate: '2026-11-25',
    };
    const res = await h.inject('POST', '/api/v1/bouts', { token: directorate, body: bout });
    expect(res.statusCode, res.body).toBe(201);
    const [mirror] = await rows<{ outcome: string; score: string }>(sql`
      select outcome, score from bouts where athlete_id = ${w2!.id} and opponent_athlete_id = ${w1!.id} and bout_date = '2026-11-25'`);
    expect(mirror).toEqual({ outcome: 'loss', score: '2-7' });
    const notH2h = await h.inject('POST', '/api/v1/bouts', {
      token: directorate,
      body: { ...bout, id: uuidv7(), athleteId: asha.id, opponentAthleteId: mate.id },
    });
    expect(notH2h.json().code).toBe('not_head_to_head');
    expect((await h.inject('POST', '/api/v1/ratings/recompute', { token: coach })).statusCode).toBe(403);
    const run = await h.inject('POST', '/api/v1/ratings/recompute', { token: scientist });
    expect(run.json().snapshots).toBeGreaterThan(0);
    const rec = (
      await h.inject('GET', `/api/v1/athletes/${w1!.id}/competition-record`, { token: directorate })
    ).json();
    expect(rec.bouts[0]).toMatchObject({ outcome: 'win', opponentAthleteId: w2!.id });
    expect(rec.ratings.length).toBeGreaterThan(0);
    const last = rec.ratings.at(-1);
    expect(last.rating).toBeGreaterThan(1000);
    expect(last.rd).toBeLessThan(350);
  });
});

describe('result-sheet extraction', () => {
  const count = async () =>
    (
      await rows<{ n: number }>(
        sql`select count(*)::int n from competition_results where competition_id = ${approved} and source = 'extraction'`,
      )
    )[0]!.n;

  it('suggests the right athletes, needs a decision on every row, then saves confirmed rows only', async () => {
    fake.next = [
      {
        rowNo: 1,
        name: asha.nameEn,
        dob: asha.dob,
        institution: null,
        event: '100 m',
        performance: 12.7,
        rank: 1,
        medal: 'gold',
      },
      {
        rowNo: 2,
        name: mate.nameEn,
        dob: mate.dob,
        institution: null,
        event: null,
        performance: 13.05,
        rank: 2,
        medal: null,
      },
      {
        rowNo: 3,
        name: 'Zubair Khan Qureshi',
        dob: '2010-01-01',
        institution: null,
        event: null,
        performance: 13.4,
        rank: 3,
        medal: null,
      },
    ];
    const before = await count();
    const up = await h.inject('POST', `/api/v1/competitions/${approved}/extractions`, {
      token: coach,
      body: { fileName: 'sheet.jpg', mimeType: 'image/jpeg', dataBase64: b64('jpeg'), ageCategory: 'U16' },
    });
    expect(up.statusCode, up.body).toBe(201);
    const job = up.json();
    expect(job.status).toBe('reviewing');
    expect(job.rows[0].match.athleteId).toBe(asha.id);
    expect(job.rows[0].corrected.eventId).toBe(eventId); // "100 m" matched to ATH_100M
    expect(job.rows[1].match.athleteId).toBe(mate.id);
    expect(job.rows[2].match).toBeNull();
    expect(await count()).toBe(before);

    const done = () => h.inject('POST', `/api/v1/extractions/${job.id}/complete`, { token: coach });
    expect((await done()).json().code).toBe('rows_pending');
    const review = (rowNo: number, body: Record<string, unknown>) =>
      h.inject('PATCH', `/api/v1/extractions/${job.id}/rows/${rowNo}`, { token: coach, body });
    expect((await review(1, { status: 'confirmed' })).statusCode).toBe(200);
    expect((await review(2, { status: 'confirmed' })).statusCode).toBe(400); // no event on the row yet
    expect((await review(2, { status: 'confirmed', eventId, performance: 13.0 })).statusCode).toBe(200);
    expect((await review(3, { status: 'rejected' })).statusCode).toBe(200);
    expect(await count()).toBe(before);

    const fin = await done();
    expect(fin.json().created).toBe(2);
    expect(await count()).toBe(before + 2);
    const [mateRow] = await rows<{ performance: number; age: string }>(sql`
      select performance, age_category age from competition_results
      where competition_id = ${approved} and athlete_id = ${mate.id} and source = 'extraction'`);
    expect(mateRow).toEqual({ performance: 13, age: 'U16' });
    expect((await done()).json().code).toBe('not_reviewing');
  });

  it('records why a sheet could not be read, and keeps uploads private to the uploader', async () => {
    fake.next = new ExtractionError('unsupported_file', 'Photos and PDFs need the AI sheet reader');
    const up = await h.inject('POST', `/api/v1/competitions/${approved}/extractions`, {
      token: coach,
      body: { fileName: 'x.pdf', mimeType: 'application/pdf', dataBase64: b64('%PDF') },
    });
    expect(up.json()).toMatchObject({
      status: 'failed',
      error: 'Photos and PDFs need the AI sheet reader',
      rows: [],
    });
    expect(
      (await h.inject('GET', `/api/v1/extractions/${up.json().id}`, { token: outsider })).statusCode,
    ).toBe(404);
    const mine = await h.inject('GET', `/api/v1/competitions/${approved}/extractions`, { token: coach });
    expect(
      mine
        .json()
        .map((x: { status: string }) => x.status)
        .sort(),
    ).toEqual(['completed', 'failed']);
  });
});

describe('offline entry through sync', () => {
  it('accepts a competition result pushed from a device and serves it back in the pull', async () => {
    const r = result({ athleteId: mate.id, ageCategory: 'U18', performance: 13.3, rank: 4 });
    const res = await h.inject('POST', '/api/v1/sync/push', {
      token: coach,
      body: {
        batch: [
          { clientId: uuidv7(), entity: 'competition_result', op: 'upsert', baseVersion: null, payload: r },
        ],
      },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().results[0]).toMatchObject({ status: 'accepted' });
    const ref = await h.inject('GET', '/api/v1/sync/reference', { token: coach });
    expect(ref.json().competitions.some((c: { id: string }) => c.id === approved)).toBe(true);
    expect(ref.json().sportEvents.some((e: { id: string }) => e.id === eventId)).toBe(true);
  });
});
