import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nodeSqlite } from '../test/node-sqlite';
import { OfflineStore } from './store';
import { athleteAnalytics, athletes, sessionsOn, squadAthletes, squads } from './repos';

let driver: ReturnType<typeof nodeSqlite>;
let store: OfflineStore;
const up = (entity: string, data: Record<string, unknown>, seq: number) => ({
  entity: entity as never,
  id: String(data.id),
  seq,
  op: 'upsert' as const,
  data: { version: 1, ...data },
});

beforeEach(async () => {
  driver = nodeSqlite();
  store = new OfflineStore(driver);
  await store.init();
  await store.applyPull(
    [
      up('institutions', { id: 'i1', name: 'Sports Hostel Lucknow', defaultPresent: false }, 1),
      up('squads', { id: 'q1', institutionId: 'i1', name: 'U-14 Athletics', active: true, timetable: [{ weekday: 1, start: '06:00', minutes: 90 }] }, 2),
      up('squads', { id: 'q2', institutionId: 'i1', name: 'Kabaddi', active: true }, 3),
      up('athletes', { id: 'a1', humanId: 'UP-1', nameEn: 'Ravi', status: 'active' }, 4),
      up('athletes', { id: 'a2', humanId: 'UP-2', nameEn: 'Asha', status: 'active' }, 5),
      up('athletes', { id: 'a3', humanId: 'UP-3', nameEn: 'Zoya', status: 'active' }, 6),
      up('enrolments', { id: 'e1', athleteId: 'a1', squadId: 'q1', status: 'active' }, 7),
      up('enrolments', { id: 'e2', athleteId: 'a2', squadId: 'q1', status: 'active' }, 8),
      up('enrolments', { id: 'e3', athleteId: 'a3', squadId: 'q1', status: 'exited' }, 9),
      up('training_sessions', { id: 's1', squadId: 'q1', sessionDate: '2026-12-06', actualMinutes: 60, squadRpe: 5 }, 10),
      up('attendance', { id: 'm1', sessionId: 's1', athleteId: 'a1', status: 'present' }, 11),
      up('attendance', { id: 'm2', sessionId: 's1', athleteId: 'a2', status: 'sick' }, 12),
    ],
    '12',
    false,
  );
});
afterEach(() => driver.close());

describe('offline repositories', () => {
  it('lists squads with institution, attendance default and active athletes only', async () => {
    expect(await squads(store)).toEqual([
      expect.objectContaining({ id: 'q2', athleteCount: 0, timetable: [] }),
      expect.objectContaining({ id: 'q1', institutionName: 'Sports Hostel Lucknow', defaultPresent: false, athleteCount: 2, timetable: [{ weekday: 1, start: '06:00', minutes: 90 }] }),
    ]);
    expect((await squadAthletes(store, 'q1')).map((a) => a.nameEn)).toEqual(['Asha', 'Ravi']);
    expect((await athletes(store)).find((a) => a.id === 'a3')!.squadIds).toEqual([]);
  });

  it('summarises a day’s sessions with attendance and sync state', async () => {
    const [s] = await sessionsOn(store, '2026-12-06');
    expect(s).toMatchObject({ id: 's1', present: 1, marked: 2, sync: 'synced' });
    await store.write('attendance', { id: 'new', sessionId: 's1', athleteId: 'a2', status: 'present' });
    const [after] = await sessionsOn(store, '2026-12-06');
    expect(after).toMatchObject({ present: 2, marked: 2 });
    expect(await sessionsOn(store, '2026-12-07')).toEqual([]);
  });
});

describe('athlete analytics and goals offline (P10–P11)', () => {
  it("reads only this athlete's status, scores, goals and results", async () => {
    await store.applyPull(
      [
        up('progress_status', { id: 'p1', athleteId: 'a2', cycleEnd: '2026-11-21', status: 'stalled', isLatest: true }, 13),
        up('metric_scores', { id: 's1', athleteId: 'a2', metricCode: 'speed', asOf: '2026-11-21', score: 44 }, 14),
        up('metric_scores', { id: 's2', athleteId: 'a1', metricCode: 'speed', asOf: '2026-11-21', score: 70 }, 15),
        up('goals', { id: 'g1', athleteId: 'a2', kind: 'test', testCode: 'SPRINT_50M', titleEn: 'Faster', status: 'active' }, 16),
        up('results', { id: 'r1', athleteId: 'a2', testCode: 'SPRINT_50M', value: 7.9, measuredOn: '2026-11-21', status: 'valid' }, 17),
      ],
      '17',
      false,
    );
    const a = await athleteAnalytics(store, 'a2');
    expect(a.progress.map((p) => p.id)).toEqual(['p1']);
    expect(a.scores.map((s) => s.id)).toEqual(['s1']);
    expect(a.goals.map((g) => g.id)).toEqual(['g1']);
    expect(a.results.map((r) => r.value)).toEqual([7.9]);
  });
});
