import { describe, expect, it } from 'vitest';
import { NetworkError, type DashboardSummary } from '@khel/api-client';
import { cacheKey, childLines, kpiLines, loadSummary } from './dashboards';

const child = (id: string, name: string, withStatus: number, stalled: number) => ({
  id,
  name,
  nameHi: `${name}-hi`,
  athletes: withStatus + 2,
  tested: withStatus,
  withStatus,
  stalled,
  onTrack: withStatus - stalled,
  testCoverage: 0.5,
  attendanceRate: null,
  openCases: 0,
  dqScore: null,
  facilityIndex: null,
  status: null,
});

const summary = (over: Partial<DashboardSummary> = {}) =>
  ({
    node: { level: 'district', id: 'd1', name: 'Lucknow', nameHi: 'लखनऊ' },
    path: [],
    childLevel: 'institution',
    period: { kind: 'month', key: '2026-11', from: '2026-11-01', to: '2026-11-30' },
    kpis: [
      {
        code: 'test_coverage',
        nameEn: 'Test coverage',
        nameHi: 'परीक्षण कवरेज',
        definitionEn: '',
        definitionHi: '',
        unit: 'percent',
        better: 'higher',
        value: 0.82,
        previous: 0.7,
        change: 0.12,
        trend: 'better',
      },
    ],
    children: [child('a', 'Alpha', 10, 1), child('b', 'Beta', 10, 4), child('c', 'Gamma', 0, 0)],
    ...over,
  }) as DashboardSummary;

function memoryStore() {
  const m = new Map<string, string | null>();
  return {
    getMeta: async (k: string) => m.get(k) ?? null,
    setMeta: async (k: string, v: string | null) => void m.set(k, v),
    m,
  };
}

describe('dashboard summary on the phone', () => {
  it('caches each load per node and reads the cache when offline', async () => {
    const store = memoryStore();
    const q = { level: 'district' as const, id: 'd1' };
    const now = new Date('2026-12-07T05:00:00Z');
    const online = await loadSummary(async () => summary(), store, q, now);
    expect(online).toMatchObject({ offline: false, fetchedAt: now.toISOString() });
    expect(store.m.has(cacheKey(q))).toBe(true);

    const offline = await loadSummary(
      async () => {
        throw new NetworkError('offline');
      },
      store,
      q,
    );
    expect(offline.offline).toBe(true);
    expect(offline.fetchedAt).toBe(now.toISOString());
    expect(offline.summary?.node.name).toBe('Lucknow');

    const other = await loadSummary(
      async () => {
        throw new NetworkError('offline');
      },
      store,
      { level: 'district', id: 'd2' },
    );
    expect(other).toEqual({ summary: null, fetchedAt: null, offline: true });
  });

  it('passes other errors to the caller', async () => {
    await expect(
      loadSummary(
        async () => {
          throw new Error('Forbidden');
        },
        memoryStore(),
        {},
      ),
    ).rejects.toThrow('Forbidden');
  });

  it('formats KPI lines as on the web, in the reader language', () => {
    expect(kpiLines(summary(), 'hi')[0]).toEqual({
      code: 'test_coverage',
      name: 'परीक्षण कवरेज',
      value: '82%',
      change: '+12 pt',
      previous: '70%',
      trend: 'better',
    });
  });

  it('lists children worst first and targets the next level or the athlete', () => {
    const lines = childLines(summary(), 'en');
    expect(lines.map((l) => [l.name, l.stalled])).toEqual([
      ['Beta', '40%'],
      ['Alpha', '10%'],
      ['Gamma', '—'],
    ]);
    expect(lines[0]!.target).toEqual({ kind: 'node', level: 'institution', id: 'b' });
    const squad = childLines(summary({ childLevel: 'athlete' }), 'en');
    expect(squad[0]!.target).toEqual({ kind: 'athlete', id: 'b' });
  });
});
