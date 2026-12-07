import { describe, expect, it } from 'vitest';
import type { SyncReferencePack } from '@khel/core';
import { buildCompetitionResult, competitionEvents, entryCompetitions, type ResultForm } from './competition';

const ATH = '0190a000-0000-7000-8000-0000000000a1';
const BOX = '0190a000-0000-7000-8000-0000000000a2';
const comp = (id: string, sportId: string, startOn: string, name = 'Meet') => ({
  id,
  name,
  nameHi: null,
  level: 'district',
  sportId,
  ageCategories: ['U16'],
  startOn,
  endOn: startOn,
  venue: null,
});
const C1 = '0190a000-0000-7000-8000-0000000000c1';
const C2 = '0190a000-0000-7000-8000-0000000000c2';
const C3 = '0190a000-0000-7000-8000-0000000000c3';
const pack = {
  tests: [],
  batteries: [],
  norms: [],
  reasonCodes: [],
  settings: {},
  competitions: [comp(C1, ATH, '2026-10-01'), comp(C2, BOX, '2026-11-20'), comp(C3, ATH, '2026-12-20')],
  sportEvents: [
    {
      id: 'e1',
      sportId: ATH,
      code: '100M',
      name: '100 m',
      nameHi: '100 मीटर',
      unit: 's',
      direction: 'lower',
    },
    {
      id: 'e2',
      sportId: BOX,
      code: 'BOUT',
      name: 'Bout',
      nameHi: 'मुक़ाबला',
      unit: 'rank',
      direction: 'lower',
    },
  ],
} as SyncReferencePack;

const form = (over: Partial<ResultForm> = {}): ResultForm => ({
  competitionId: C1,
  athleteId: '0190a000-0000-7000-8000-0000000000e1',
  eventId: '0190a000-0000-7000-8000-0000000000d1',
  ageCategory: 'U16',
  performance: '12,84',
  rank: '',
  medal: null,
  ...over,
});
const ID = '0190a000-0000-7000-8000-0000000000f1';

describe('offline competition entry', () => {
  it('offers competitions that have started, newest first, with their sport events', () => {
    const list = entryCompetitions(pack, '2026-12-07');
    expect(list.map((c) => c.id)).toEqual([C2, C1]);
    expect(competitionEvents(pack, list[1]).map((e) => e.code)).toEqual(['100M']);
    expect(entryCompetitions(null, '2026-12-07')).toEqual([]);
  });

  it('builds the write the server validates, reading a comma as the decimal point', () => {
    const out = buildCompetitionResult(form(), ID);
    expect(out).toEqual({
      ok: true,
      payload: expect.objectContaining({
        id: ID,
        performance: 12.84,
        rank: null,
        round: 'final',
        ageCategory: 'U16',
      }),
    });
  });

  it('names the first thing missing or wrong', () => {
    expect(buildCompetitionResult(form({ competitionId: null }), ID)).toEqual({
      ok: false,
      error: 'needCompetition',
    });
    expect(buildCompetitionResult(form({ athleteId: null }), ID)).toEqual({
      ok: false,
      error: 'needAthlete',
    });
    expect(buildCompetitionResult(form({ eventId: null }), ID)).toEqual({ ok: false, error: 'needEvent' });
    expect(buildCompetitionResult(form({ performance: '' }), ID)).toEqual({ ok: false, error: 'needValue' });
    expect(buildCompetitionResult(form({ performance: '12.8s' }), ID)).toEqual({
      ok: false,
      error: 'badNumber',
    });
    expect(buildCompetitionResult(form({ performance: '', rank: '1.5' }), ID)).toEqual({
      ok: false,
      error: 'badNumber',
    });
    expect(buildCompetitionResult(form({ performance: '', rank: '2' }), ID)).toMatchObject({ ok: true });
  });
});

describe('queued competition result', () => {
  it('is stored at once and queued as a competition_result write', async () => {
    const { nodeSqlite } = await import('../test/node-sqlite');
    const { OfflineStore } = await import('../offline/store');
    const driver = nodeSqlite();
    const store = new OfflineStore(driver);
    await store.init();
    const out = buildCompetitionResult(form({ performance: '', rank: '1', medal: 'gold' }), ID);
    if (!out.ok) throw new Error(out.error);
    await store.write('competition_result', out.payload);
    expect(await store.get('competition_results', ID)).toMatchObject({ rank: 1, medal: 'gold' });
    const [queued] = await store.pending(10);
    expect(queued).toMatchObject({ entity: 'competition_result', recordId: ID });
    driver.close();
  });
});
