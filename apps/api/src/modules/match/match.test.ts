import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import {
  analyseMatch,
  calibrateCourt,
  matchObservations,
  type CourtDefinition,
  type MatchSettings,
} from '@khel/core';
import { cameraLookingAt, syntheticMatch, type SyntheticMatch } from '@khel/core/match/synthetic';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let head: string;
let officer: string;
let otherOfficer: string;
let otherHead: string;
let athlete: { id: string; name: string; humanId: string };
let outsider: string;
let court: CourtDefinition;
let settings: MatchSettings;
let match: SyntheticMatch;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const call = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });
const setPurposes = (id: string, purposes: string[]) =>
  h.handle.db.execute(
    sql`update athletes set consent_purposes = ${JSON.stringify(purposes)}::jsonb where id = ${id}`,
  );
const body = (extra: Record<string, unknown> = {}) => ({
  courtCode: 'BADMINTON_SINGLES',
  title: 'Practice singles',
  recordedOn: '2026-12-01',
  clicks: match.clicks,
  observations: match.observations,
  ...extra,
});
const create = async (token = head, extra: Record<string, unknown> = {}) => {
  const res = await call('POST', '/match-analyses', token, body(extra));
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as { id: string; [k: string]: unknown };
};
const metaReply = (content: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

beforeAll(async () => {
  h = await createHarness({ env: { META_API_KEY: 'test-only' } });
  // An athlete at an institution with a head, in a district with an officer; and one from another district.
  const [a] = await rows<{ id: string; name: string; human_id: string; inst: string; district: string }>(sql`
    select a.id, a.name_en name, a.human_id, i.id inst, i.district_id district
    from athletes a join institutions i on i.id = a.primary_institution_id
    where a.deleted_at is null
      and exists (select 1 from positions p where p.role = 'institution_head' and p.scope_id = i.id and p.holder_user_id is not null)
      and exists (select 1 from positions p where p.role = 'district_officer' and p.scope_id = i.district_id and p.holder_user_id is not null)
    order by a.human_id limit 1`);
  athlete = { id: a!.id, name: a!.name, humanId: a!.human_id };
  const [b] = await rows<{ id: string }>(sql`
    select a.id from athletes a join institutions i on i.id = a.primary_institution_id
    where a.deleted_at is null and i.district_id <> ${a!.district} limit 1`);
  outsider = b!.id;
  head = (await h.tokenFor('institution_head', sql`scope_id = ${a!.inst}`)).token;
  officer = (await h.tokenFor('district_officer', sql`scope_id = ${a!.district}`)).token;
  otherOfficer = (await h.tokenFor('district_officer', sql`scope_id <> ${a!.district}`)).token;
  otherHead = (await h.tokenFor('institution_head', sql`scope_id <> ${a!.inst}`)).token;
  await setPurposes(athlete.id, ['development_monitoring', 'video']);
  await setPurposes(outsider, ['development_monitoring', 'video']);

  const setup = (await call('GET', '/match/setup', head)).json();
  court = setup.courts.BADMINTON_SINGLES;
  settings = setup.settings;
  match = syntheticMatch({
    court,
    camera: cameraLookingAt([3.05, -4, 5], [3.05, 7, 0], 1500, 1920, 1080),
    width: 1920,
    height: 1080,
    fps: 30,
    rallies: 3,
    shotsPerRally: 5,
    flightS: 0.9,
    restS: 3,
    overhead: [2],
    backhand: [3],
    noisePx: 1,
    seed: 3,
  });
}, 240_000);
afterAll(() => h?.close());

describe('match analysis API (P25-T05)', () => {
  it('publishes courts, detection and thresholds from config', async () => {
    const res = await call('GET', '/match/setup', officer);
    expect(res.statusCode, res.body).toBe(200);
    const setup = res.json();
    expect(Object.keys(setup.courts)).toEqual(
      expect.arrayContaining(['BADMINTON_SINGLES', 'BADMINTON_DOUBLES', 'KABADDI_MEN']),
    );
    expect(setup.detection.personModel.version).toMatch(/efficientdet/);
    expect(setup.settings.ball.turnMinKick).toBeGreaterThan(0);
    expect(setup.insights).toBe(true);
    // A pilot until the field validation gates pass (implementation/PHASE_25.md).
    expect(setup.pilot).toBe(true);
  });

  it('recomputes the analysis on the server from what the browser observed', async () => {
    const view = await create();
    const observations = matchObservations.parse(match.observations);
    const local = analyseMatch(
      observations,
      court,
      calibrateCourt(court, match.clicks, observations, settings),
      settings,
    );
    expect(view.analysis).toEqual(JSON.parse(JSON.stringify(local)));
    expect(view).toMatchObject({ status: 'draft', mine: true, sportCode: 'BADMINTON' });
    expect((view.analysis as { summary: { rallies: number } }).summary.rallies).toBe(3);
    expect(view.participants).toEqual([
      { playerKey: 'P1', team: 'A', handedness: 'right', athlete: null, linked: false },
      { playerKey: 'P2', team: 'B', handedness: 'right', athlete: null, linked: false },
    ]);
    expect((view.findings as { code: string }[]).map((f) => f.code)).toContain('most_distance');
  });

  it('links an athlete only with scope and video consent', async () => {
    const out = await call(
      'POST',
      '/match-analyses',
      head,
      body({ participants: [{ playerKey: 'P1', athleteId: outsider }] }),
    );
    expect(out.statusCode, out.body).toBe(404);
    await setPurposes(athlete.id, ['development_monitoring']);
    const refused = await call(
      'POST',
      '/match-analyses',
      head,
      body({ participants: [{ playerKey: 'P1', athleteId: athlete.id }] }),
    );
    expect(refused.statusCode).toBe(422);
    expect(refused.json().code).toBe('consent_required');
    await setPurposes(athlete.id, ['development_monitoring', 'video']);
    const view = await create(head, {
      participants: [{ playerKey: 'P1', athleteId: athlete.id, handedness: 'left' }],
    });
    expect((view.participants as unknown[])[0]).toMatchObject({
      playerKey: 'P1',
      handedness: 'left',
      linked: true,
      athlete: { id: athlete.id, name: athlete.name, humanId: athlete.humanId },
    });
  });

  it('keeps drafts to their maker and shows confirmed ones within linked athletes’ scope', async () => {
    const view = await create(head, { participants: [{ playerKey: 'P1', athleteId: athlete.id }] });
    expect((await call('GET', `/match-analyses/${view.id}`, officer)).statusCode).toBe(404);
    const confirmed = await call('POST', `/match-analyses/${view.id}/confirm`, head);
    expect(confirmed.statusCode, confirmed.body).toBe(200);
    expect(confirmed.json().status).toBe('confirmed');
    const seen = await call('GET', `/match-analyses/${view.id}`, officer);
    expect(seen.statusCode, seen.body).toBe(200);
    expect(seen.json()).toMatchObject({
      mine: false,
      participants: [{ athlete: { id: athlete.id } }, { athlete: null }],
    });
    expect((await call('GET', `/match-analyses/${view.id}`, otherOfficer)).statusCode).toBe(404);
    const listed = (await call('GET', '/match-analyses', officer)).json() as { id: string }[];
    expect(listed.map((r) => r.id)).toContain(view.id);
    expect((await call('POST', `/match-analyses/${view.id}/confirm`, officer)).statusCode).toBe(403);
    const audited = await rows<{ n: number }>(
      sql`select count(*)::int n from audit_events where action = 'match.view' and object_id = ${view.id}`,
    );
    expect(audited[0]!.n).toBeGreaterThan(0);
  });

  it('recomputes with the handedness the coach sets, and freezes once confirmed', async () => {
    const view = await create();
    type Player = { shots: Record<string, number> };
    const overheads = (v: { analysis: unknown }) =>
      (v.analysis as { players: Player[] }).players.reduce(
        (n, p) => n + p.shots.overhead! + p.shots.smash!,
        0,
      );
    expect(overheads({ analysis: view.analysis })).toBeGreaterThan(0);
    // Marked left-handed, the analysis reads the left wrist, which never rose above the head.
    const res = await call('PUT', `/match-analyses/${view.id}/participants`, head, {
      participants: [
        { playerKey: 'P1', handedness: 'left' },
        { playerKey: 'P2', handedness: 'left' },
      ],
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(overheads(res.json())).toBe(0);
    expect(res.json().participants.map((p: { handedness: string }) => p.handedness)).toEqual([
      'left',
      'left',
    ]);
    await call('POST', `/match-analyses/${view.id}/confirm`, head);
    const frozen = await call('PUT', `/match-analyses/${view.id}/participants`, head, { participants: [] });
    expect(frozen.statusCode).toBe(422);
  });

  it('writes coaching insights from facts without names, once per language', async () => {
    const view = await create(head, { participants: [{ playerKey: 'P1', athleteId: athlete.id }] });
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      metaReply({
        summary: 'Three rallies of five shots each.',
        players: [
          {
            player: 'P1',
            strengths: 'Covers the court well.',
            focus: 'Backhand clears.',
            drill: '3 × 10 clears.',
          },
          { player: 'P9', strengths: 'x', focus: 'x', drill: 'x' },
        ],
        team: null,
      }),
    );
    try {
      const first = await call('POST', `/match-analyses/${view.id}/insights`, head, { lang: 'en' });
      expect(first.statusCode, first.body).toBe(200);
      expect(first.json().insights.players.map((p: { player: string }) => p.player)).toEqual(['P1']);
      const sent = String(fetcher.mock.calls[0]![1]!.body);
      for (const secret of [athlete.id, athlete.name, athlete.humanId]) expect(sent).not.toContain(secret);
      const facts = JSON.parse(JSON.parse(sent).messages[1].content);
      expect(facts.players.map((p: { player: string }) => p.player)).toEqual(['P1', 'P2']);
      await call('POST', `/match-analyses/${view.id}/insights`, head, { lang: 'en' });
      expect(fetcher).toHaveBeenCalledTimes(1);
      const hindi = await call('POST', `/match-analyses/${view.id}/insights`, head, { lang: 'hi' });
      expect(hindi.statusCode).toBe(200);
      expect(fetcher).toHaveBeenCalledTimes(2);
      fetcher.mockImplementation(async () => new Response('busy', { status: 503 }));
      const other = await create();
      const down = await call('POST', `/match-analyses/${other.id}/insights`, head, { lang: 'en' });
      expect(down.statusCode).toBe(503);
    } finally {
      fetcher.mockRestore();
    }
  });

  it('refuses unknown courts, too few court points and clicks that do not fit the court', async () => {
    const unknown = await call('POST', '/match-analyses', head, body({ courtCode: 'PADEL' }));
    expect(unknown.json().code).toBe('unknown_court');
    const [k1, k2, k3] = Object.keys(match.clicks);
    const few = Object.fromEntries([k1!, k2!, k3!].map((k) => [k, match.clicks[k]]));
    expect((await call('POST', '/match-analyses', head, body({ clicks: few }))).json().code).toBe(
      'calibration_points',
    );
    const shifted = {
      ...match.clicks,
      farLeft: [match.clicks.farLeft![0] + 90, match.clicks.farLeft![1] - 60],
    };
    expect((await call('POST', '/match-analyses', head, body({ clicks: shifted }))).json().code).toBe(
      'calibration_error',
    );
    expect((await call('POST', '/match-analyses', officer, body())).statusCode).toBe(403);
  });

  it('removes analyses at their retention date and when a linked athlete withdraws video consent', async () => {
    const old = await create();
    const linked = await create(head, { participants: [{ playerKey: 'P2', athleteId: athlete.id }] });
    const kept = await create();
    await h.handle.db.execute(
      sql`update match_analyses set retention_until = '2020-01-01' where id = ${old.id}`,
    );
    await setPurposes(athlete.id, ['development_monitoring']);
    try {
      const { purged } = await h.app.services.matches.purge();
      expect(purged).toBeGreaterThanOrEqual(2);
    } finally {
      await setPurposes(athlete.id, ['development_monitoring', 'video']);
    }
    const left = await rows<{ id: string }>(
      sql`select id from match_analyses where id in (${old.id}, ${linked.id}, ${kept.id})`,
    );
    expect(left.map((r) => r.id)).toEqual([kept.id]);
  });

  it('lets only the maker delete an analysis', async () => {
    const view = await create();
    expect((await call('DELETE', `/match-analyses/${view.id}`, officer)).statusCode).toBe(403);
    expect((await call('DELETE', `/match-analyses/${view.id}`, otherHead)).statusCode).toBe(404);
    expect((await call('DELETE', `/match-analyses/${view.id}`, head)).statusCode).toBe(204);
    expect((await call('GET', `/match-analyses/${view.id}`, head)).statusCode).toBe(404);
  });
});
