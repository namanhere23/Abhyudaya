import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { GRAVITY, istToday, uuidv7, type LiveRepInput } from '@khel/core';
import { MemoryFileStorage } from '../../adapters';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
const storage = new MemoryFileStorage();
let athleteId: string;
let head: string;
let self: string;
let scientist: string;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const call = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });
const setPurposes = (purposes: string[]) =>
  h.handle.db.execute(
    sql`update athletes set consent_purposes = ${JSON.stringify(purposes)}::jsonb where id = ${athleteId}`,
  );

/** Foot height per frame for a 0.45 s flight at 240 fps: about 24.8 cm. */
const jumpSignal = Array.from({ length: 260 }, (_, i) => {
  const t = (i - 60.4) / 240;
  const v0 = (GRAVITY * 0.45) / 2;
  return t > 0 && t < 0.45 ? (v0 * t - (GRAVITY / 2) * t * t) * 100 : 0;
});

const capture = async (body: Record<string, unknown> = {}) =>
  call('POST', `/athletes/${athleteId}/videos`, head, { testCode: 'CMJ_VIDEO', frameRate: 240, ...body });

beforeAll(async () => {
  h = await createHarness({ adapters: { storage }, env: { META_API_KEY: 'test-only' } });
  const a = await h.tokenFor('athlete');
  self = a.token;
  const [row] = await rows<{ id: string; inst: string }>(
    sql`select id, primary_institution_id inst from athletes where user_id = ${a.userId}`,
  );
  athleteId = row!.id;
  head = (await h.tokenFor('institution_head', sql`scope_id = ${row!.inst}`)).token;
  scientist = (await h.tokenFor('sports_scientist')).token;
  await setPurposes(['development_monitoring', 'video']);
}, 240_000);
afterAll(() => h?.close());

describe('video capture rules (P18-T07)', () => {
  it('publishes the per-test setup from config', async () => {
    const res = await call('GET', '/video/setup', head);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({
      analysis: { CMJ_VIDEO: { kind: 'jump' }, PUSH_UPS: { kind: 'reps' } },
      minFps: { jump: 120, reps: 30, sprint: 60 },
      poseModel: { version: expect.any(String) },
    });
  });

  it('needs video consent: withdrawal blocks capture', async () => {
    await setPurposes(['development_monitoring']);
    const res = await capture();
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'consent_required' });
    await setPurposes(['development_monitoring', 'video']);
    expect((await capture()).statusCode).toBe(201);
  });

  it('refuses a frame rate below the analysis minimum and tests not measured from video', async () => {
    const low = await capture({ frameRate: 60 });
    expect(low.statusCode).toBe(422);
    expect(low.json()).toMatchObject({ code: 'low_fps' });
    const other = await capture({ testCode: 'HEIGHT' });
    expect(other.json()).toMatchObject({ code: 'not_video_test' });
  });

  it('keeps athletes and guardians away from video', async () => {
    expect((await call('GET', `/athletes/${athleteId}/videos`, self)).statusCode).toBe(403);
    expect(
      (await call('POST', `/athletes/${athleteId}/videos`, self, { testCode: 'CMJ_VIDEO', frameRate: 240 }))
        .statusCode,
    ).toBe(403);
  });
});

describe('publishing a live set', () => {
  const route = () => `/athletes/${athleteId}/live-rep-sets`;
  function set(testCode: LiveRepInput['testCode'], count = 12): LiveRepInput {
    const criteria =
      testCode === 'PUSH_UPS'
        ? { joint: 'elbow' as const, low: 90, high: 150, minRepMs: 400 }
        : { joint: 'hip' as const, low: 75, high: 120, minRepMs: 500 };
    return {
      testCode,
      criteria,
      measuredOn: istToday(),
      modelVersion: 'device-test',
      sessionId: uuidv7(),
      count,
      samples: Array.from({ length: count * 20 + 1 }, (_, i) => [Math.round((i * 1000) / 30), i % 20 === 0 ? 165 : 60]),
    };
  }

  it.each(['PUSH_UPS', 'CURL_UPS'] as const)(
    'publishes %s exactly once and stores no footage',
    async (code) => {
      // Use the athlete's normal count so the ordinary Stop path needs no outlier override.
      const [previous] = await rows<{ value: number }>(sql`select value from results
        where athlete_id = ${athleteId} and test_code = ${code} and status = 'valid' and value is not null
        order by measured_on desc, created_at desc limit 1`);
      const body = set(code, Math.max(1, Math.round(previous?.value ?? 12)));
      const send = () => call('POST', route(), head, body);
      const [first, retry] = await Promise.all([send(), send()]);
      expect(first.statusCode, first.body).toBe(200);
      expect(retry.json()).toEqual(first.json());
      expect(first.json()).toMatchObject({ value: body.count, resultId: expect.any(String) });
      const detail = await call('GET', '/videos/' + body.sessionId, head);
      expect(detail.json()).toMatchObject({ hasFile: false, analyses: [{ confirmed: true, value: body.count }] });
      expect((await call('POST', route(), head, { ...body, count: body.count + 1 })).statusCode).toBe(409);
    },
  );

  it('rolls back mismatched counts, slow frames and missing consent', async () => {
    const body = set('PUSH_UPS');
    const send = (extra: Partial<LiveRepInput>) => call('POST', route(), head, { ...body, ...extra });
    expect((await send({ count: 7 })).json().code).toBe('count_mismatch');
    expect((await send({ samples: body.samples.map(([ms, a]) => [ms * 2, a]) })).json().code).toBe('low_fps');
    expect((await call('GET', '/videos/' + body.sessionId, head)).statusCode).toBe(404);
    expect((await call('POST', route(), self, body)).statusCode).toBe(403);
    await setPurposes(['development_monitoring']);
    try {
      expect((await send({})).json().code).toBe('consent_required');
    } finally {
      await setPurposes(['development_monitoring', 'video']);
    }
  });
});

describe('measurement and confirmation (P18-T04, T07)', () => {
  it('keeps the approved experiment open on occlusion and evaluates a fresh follow-up once', async () => {
    const [position] = await rows<{
      id: string;
    }>(sql`select p.id from positions p join coaches c on c.user_id=p.holder_user_id
       join squad_coaches sc on sc.coach_id=c.id join enrolments e on e.squad_id=sc.squad_id
       where e.athlete_id=${athleteId} and p.role='coach' and e.end_on is null and sc.valid_to is null limit 1`);
    const coach = await h.tokenForPosition(position!.id);
    const path = `/athletes/${athleteId}/push-up-challenges`;
    async function record(lastOffset: number | null) {
      const v = (
        await capture({
          testCode: 'PUSH_UPS',
          frameRate: 30,
          uploadReason: 'review',
          upload: {
            fileName: 'rep.mp4',
            mimeType: 'video/mp4',
            dataBase64: Buffer.from('replay bytes ' + lastOffset).toString('base64'),
          },
        })
      ).json();
      const signal = [
        170,
        ...Array(20).fill(80),
        170,
        ...Array(20).fill(80),
        170,
        ...Array(20).fill(80),
        170,
      ];
      const result = await call('POST', `/videos/${v.id}/analyses`, head, {
        modelVersion: 'pose',
        signal,
        hipOffsets: signal.map((_, i) => (i > 42 ? lastOffset : 0)),
      });
      expect(result.statusCode, result.body).toBe(201);
      return result.json().id;
    }
    const baseline = await record(0.1);
    const mock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        Response.json({ choices: [{ message: { content: '{"cue":"hipsLow","reps":[3]}' } }] }),
      );
    try {
      const proposed = await call('POST', path, coach, { baselineId: baseline });
      expect(proposed.statusCode, proposed.body).toBe(200);
      const e = proposed.json().id;
      expect((await call('GET', '/portal' + path, self)).json().challenges).toHaveLength(0);
      expect((await call('POST', path + '/' + e + '/decision', head, { cue: 'hipsLow' })).statusCode).toBe(
        403,
      );
      expect((await call('POST', path + '/' + e + '/decision', coach, { cue: 'depth' })).statusCode).toBe(
        422,
      );
      expect((await call('POST', path + '/' + e + '/decision', coach, { cue: 'hipsLow' })).statusCode).toBe(
        200,
      );
      const follow = (analysisId: string) =>
        call('POST', path + '/' + e + '/follow-up', coach, { analysisId, tried: true });
      expect((await follow(baseline)).statusCode).toBe(422);
      expect((await follow(await record(0.1))).statusCode).toBe(422);
      expect((await follow(await record(null))).statusCode).toBe(200);
      const after = await record(0);
      expect((await follow(after)).statusCode).toBe(200);
      expect((await follow(after)).statusCode).toBe(200);
      const board = await call('GET', '/portal' + path, self);
      expect(board.json().challenges[0]).toMatchObject({
        state: 'evaluated',
        source: 'meta',
        trials: [
          { comparison: { outcome: 'inconclusive' } },
          { comparison: { outcome: 'improved', before: 1, after: 0, matched: 3 } },
        ],
      });
      expect(board.json().recordings).toEqual([]);
      const baselineVideo = board.json().challenges[0].videoId;
      const replay = '/portal' + path + '/' + e + '/file/';
      expect((await call('GET', replay + baselineVideo, self)).rawPayload.toString()).toBe(
        'replay bytes 0.1',
      );
      expect((await call('GET', replay + (await capture()).json().id, self)).statusCode).toBe(404);
      await setPurposes(['development_monitoring']);
      expect((await call('GET', replay + baselineVideo, self)).json().code).toBe('consent_required');
      await setPurposes(['development_monitoring', 'video']);
    } finally {
      mock.mockRestore();
    }
  });
  it('generates scoped coaching, retries failures and caches each language after checking consent', async () => {
    const { id } = (await capture({ testCode: 'PUSH_UPS', frameRate: 30 })).json();
    const measured = await call('POST', `/videos/${id}/analyses`, head, {
      signal: [170, ...Array(24).fill(78), 170, ...Array(24).fill(112), 170],
      hipOffsets: [0, ...Array(24).fill(0.09), 0, ...Array(24).fill(null), 0],
      modelVersion: 'pose',
    });
    expect(measured.statusCode).toBe(201);
    const analysisId = measured.json().id;
    const url = `/videos/${id}/analyses/${analysisId}/coaching`;
    const advice = {
      observation: 'One attempt was shallow.',
      nextSet: 'Focus on a controlled descent.',
      formSteps: ['Set your hands.', 'Lower steadily.', 'Press the floor away.'],
      progression: 'Add a rep once you can repeat this depth.',
      exercise: null,
    };
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ choices: [] }))
      .mockImplementation(async () =>
        Response.json({ choices: [{ message: { content: JSON.stringify(advice) } }] }),
      );
    try {
      expect((await call('POST', url, self, { lang: 'en' })).statusCode).toBe(403);
      expect((await call('POST', url, head, { lang: 'en' })).statusCode).toBe(503);
      expect((await call('POST', url, head, { lang: 'en' })).json()).toEqual(advice);
      expect((await call('POST', url, head, { lang: 'en' })).json()).toEqual(advice);
      expect((await call('POST', url, head, { lang: 'hi' })).statusCode).toBe(200);
      expect(fetcher).toHaveBeenCalledTimes(3);
      const request = JSON.parse(String(fetcher.mock.calls[1]![1]!.body));
      const facts = JSON.parse(request.messages[1].content);
      expect(facts.current).toMatchObject({ attempted: 2, accepted: 1, partial: 1 });
      expect(facts.current.bodyLine).toEqual({
        assessedReps: 1,
        totalReps: 2,
        examples: [{ rep: 1, kind: 'hipsLow' }],
      });
      expect(request.messages[1].content).not.toContain(athleteId);
      await setPurposes(['development_monitoring']);
      expect((await call('POST', url, head, { lang: 'en' })).statusCode).toBe(422);
      expect(fetcher).toHaveBeenCalledTimes(3);
    } finally {
      fetcher.mockRestore();
      await setPurposes(['development_monitoring', 'video']);
    }
  });

  it('recomputes the jump on the server and confirms it into a video result', async () => {
    const v = (await capture()).json() as { id: string; retentionUntil: string };
    expect(v.retentionUntil > new Date().toISOString().slice(0, 10)).toBe(true);
    const an = await call('POST', `/videos/${v.id}/analyses`, head, {
      signal: jumpSignal,
      modelVersion: 'test-pose-1',
    });
    expect(an.statusCode, an.body).toBe(201);
    const analysis = an.json() as { id: string; value: number; kind: string; confirmed: boolean };
    expect(analysis).toMatchObject({ kind: 'jump', confirmed: false });
    expect(analysis.value).toBeCloseTo(24.8, 0);

    // The same plausibility and change checks as any result apply: the synthetic jump is far from the
    // athlete's last one, so the reviewer re-checks and confirms it.
    const first = await call('POST', `/videos/${v.id}/analyses/${analysis.id}/confirm`, head, {});
    expect(first.statusCode).toBe(422);
    expect(['big_change', 'implausible']).toContain((first.json() as { code: string }).code);
    const ok = await call('POST', `/videos/${v.id}/analyses/${analysis.id}/confirm`, head, {
      confirmedOutlier: true,
    });
    expect(ok.statusCode, ok.body).toBe(201);
    const { resultId } = ok.json() as { resultId: string };
    const [result] = await rows<{ method: string; value: number; test: string }>(sql`
      select r.method, r.value, t.test_code test from results r join test_versions t on t.id = r.test_version_id
      where r.id = ${resultId}`);
    expect(result).toMatchObject({ method: 'video', test: 'CMJ_VIDEO' });
    expect(result!.value).toBeCloseTo(analysis.value, 1);
    const again = await call('POST', `/videos/${v.id}/analyses/${analysis.id}/confirm`, head, {});
    expect(again.json()).toMatchObject({ code: 'already_confirmed' });
  });

  it('refuses a signal with no jump in it', async () => {
    const v = (await capture()).json() as { id: string };
    const res = await call('POST', `/videos/${v.id}/analyses`, head, {
      signal: Array(50).fill(0),
      modelVersion: 'test-pose-1',
    });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ code: 'no_event' });
  });

  it('audits every view, and keeps annotations with the video', async () => {
    const v = (await capture()).json() as { id: string };
    const note = await call('POST', `/videos/${v.id}/annotations`, scientist, {
      frame: 12,
      kind: 'line',
      data: { x1: 0, y1: 0.8, x2: 1, y2: 0.8 },
    });
    expect(note.statusCode, note.body).toBe(201);
    const detail = await call('GET', `/videos/${v.id}`, scientist);
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({ annotations: [{ frame: 12, kind: 'line' }] });
    const [audit] = await rows<{ n: number }>(
      sql`select count(*)::int n from audit_events where action = 'video.view' and object_id = ${v.id}`,
    );
    expect(audit!.n).toBe(1);
  });
});

describe('retention (P18-T07)', () => {
  it('purges uploaded bytes after consent withdrawal and past the retention date', async () => {
    const bytes = Buffer.from('fake mp4 bytes for the test').toString('base64');
    const up = await capture({
      uploadReason: 'verification',
      upload: { fileName: 'jump.mp4', mimeType: 'video/mp4', dataBase64: bytes },
    });
    expect(up.statusCode, up.body).toBe(201);
    const v = up.json() as { id: string; hasFile: boolean };
    expect(v.hasFile).toBe(true);
    const file = await call('GET', `/videos/${v.id}/file`, head);
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload.toString()).toBe('fake mp4 bytes for the test');
    expect(
      (await capture({ upload: { fileName: 'a.mp4', mimeType: 'video/mp4', dataBase64: bytes } })).json(),
    ).toMatchObject({ code: 'upload_reason' });

    // Past retention: purged even with consent in force.
    const old = (await capture()).json() as { id: string };
    await h.handle.db.execute(
      sql`update video_assets set retention_until = '2020-01-01' where id = ${old.id}`,
    );
    const first = await h.app.services.videos.purge();
    expect(first.purged).toBe(1);
    expect((await call('GET', `/videos/${old.id}`, head)).statusCode).toBe(404);
    expect((await call('GET', `/videos/${v.id}`, head)).statusCode).toBe(200);

    // Consent withdrawn: every video of the athlete goes, bytes included.
    const [f] = await rows<{ key: string }>(
      sql`select f.storage_key key from files f join video_assets v on v.file_id = f.id where v.id = ${v.id}`,
    );
    await setPurposes(['development_monitoring']);
    const second = await h.app.services.videos.purge();
    expect(second.purged).toBeGreaterThan(1);
    expect(await storage.get(f!.key)).toBeNull();
    expect((await call('GET', `/videos/${v.id}/file`, head)).statusCode).toBe(404);
    // Confirmed results stay.
    const [r] = await rows<{ n: number }>(sql`
      select count(*)::int n from results where athlete_id = ${athleteId} and method = 'video'`);
    expect(r!.n).toBeGreaterThanOrEqual(1);
    await setPurposes(['development_monitoring', 'video']);
  });
});
