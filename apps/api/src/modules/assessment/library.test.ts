import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let scientist: string;
let coach: string;

beforeAll(async () => {
  h = await createHarness();
  scientist = (await h.tokenFor('sports_scientist')).token;
  coach = (await h.tokenFor('coach')).token;
}, 120_000);
afterAll(async () => h.close());

type Def = Record<string, unknown> & { id: string; version: number; testCode: string };
const editable = (d: Def) => ({
  nameEn: d.nameEn,
  nameHi: d.nameHi,
  quality: d.quality,
  unit: d.unit,
  direction: d.direction,
  decimals: d.decimals,
  protocolEn: d.protocolEn,
  protocolHi: d.protocolHi,
  equipment: d.equipment,
  attempts: d.attempts,
  scoringRule: d.scoringRule,
  plausibility: d.plausibility,
  typicalError: d.typicalError,
  minAge: d.minAge,
  maxAge: d.maxAge,
  sportCodes: d.sportCodes,
  methods: d.methods,
  isGrowth: d.isGrowth,
});

describe('test library', () => {
  it('lists the current version of every seeded test and the batteries', async () => {
    const tests = (await h.inject('GET', '/api/v1/assessments/tests', { token: coach })).json() as Def[];
    expect(tests.map((t) => t.testCode)).toEqual(
      expect.arrayContaining(['HEIGHT', 'SPRINT_50M', 'BROAD_JUMP']),
    );
    const batteries = (await h.inject('GET', '/api/v1/assessments/batteries', { token: coach })).json();
    const hockey = batteries.find((b: { code: string }) => b.code === 'HOCKEY_U14');
    expect(hockey).toMatchObject({ sportCode: 'HOCKEY', ageMin: 9 });
    expect(hockey.tests.length).toBeGreaterThan(3);
  });

  it('saves an edit as a new version, keeps results on the old one, and refuses an edit that changes nothing', async () => {
    const before = (
      await h.inject('GET', '/api/v1/assessments/tests/SPRINT_50M', { token: scientist })
    ).json();
    const v1 = before.current as Def;
    const usedBefore = before.versions.find((v: { id: string }) => v.id === v1.id).results;
    expect(usedBefore).toBeGreaterThan(0); // the demo history was measured with this version

    const body = { ...editable(v1), typicalError: 0.1, reason: 'Technical committee reliability study' };
    const byCoach = await h.inject('PUT', '/api/v1/assessments/tests/SPRINT_50M', { token: coach, body });
    expect(byCoach.statusCode).toBe(403);

    const saved = await h.inject('PUT', '/api/v1/assessments/tests/SPRINT_50M', { token: scientist, body });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ version: v1.version + 1, typicalError: 0.1 });
    expect(saved.json().id).not.toBe(v1.id);

    const after = (
      await h.inject('GET', '/api/v1/assessments/tests/SPRINT_50M', { token: scientist })
    ).json();
    expect(after.versions.map((v: { version: number }) => v.version)).toEqual([v1.version + 1, v1.version]);
    expect(after.versions.find((v: { id: string }) => v.id === v1.id).results).toBe(usedBefore);

    const again = await h.inject('PUT', '/api/v1/assessments/tests/SPRINT_50M', { token: scientist, body });
    expect(again.statusCode).toBe(422);
    expect(again.json().code).toBe('no_change');
  });

  it('rejects a definition whose plausibility band is upside down', async () => {
    const v = (await h.inject('GET', '/api/v1/assessments/tests/BROAD_JUMP', { token: scientist })).json()
      .current;
    const res = await h.inject('PUT', '/api/v1/assessments/tests/BROAD_JUMP', {
      token: scientist,
      body: {
        ...editable(v),
        plausibility: [{ ageMin: 9, ageMax: 99, min: 330, max: 60 }],
        reason: 'Swap test',
      },
    });
    expect(res.statusCode).toBe(400);
  });
});
