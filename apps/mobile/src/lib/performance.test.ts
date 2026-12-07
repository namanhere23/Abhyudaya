import { describe, expect, it } from 'vitest';
import type { SyncReferencePack } from '@khel/core';
import { performanceView } from './performance';

const reference = {
  tests: [],
  batteries: [],
  norms: [],
  reasonCodes: [],
  settings: {
    'metrics.bands': [
      { min: 0, code: 'developing', en: 'Developing', hi: 'विकासशील' },
      { min: 50, code: 'strong', en: 'Strong', hi: 'मज़बूत' },
    ],
  },
  metrics: [
    { code: 'speed', nameEn: 'Speed', nameHi: 'गति', icon: 'gauge', colorToken: 'chart-2', displayOrder: 2 },
    {
      code: 'strength_power',
      nameEn: 'Strength / Power',
      nameHi: 'शक्ति',
      icon: 'zap',
      colorToken: 'chart-1',
      displayOrder: 1,
    },
  ],
} as SyncReferencePack;

describe('performance on the phone', () => {
  it('shows the latest status and each metric’s latest score with its band, in display order', () => {
    const v = performanceView(
      [
        {
          id: 'p1',
          athleteId: 'a',
          cycleEnd: '2026-07-04',
          status: 'on_track',
          ruleVersion: 'status-v1',
          isLatest: false,
          compositeC: 0.2,
        },
        {
          id: 'p2',
          athleteId: 'a',
          cycleEnd: '2026-11-21',
          status: 'stalled',
          ruleVersion: 'status-v1',
          isLatest: true,
          compositeC: -1.4,
        },
      ],
      [
        { id: 'm1', athleteId: 'a', metricCode: 'speed', asOf: '2026-07-04', score: 61, band: 'strong' },
        { id: 'm2', athleteId: 'a', metricCode: 'speed', asOf: '2026-11-21', score: 44, band: 'developing' },
      ],
      reference,
    );
    expect(v.status?.status).toBe('stalled');
    expect(v.metrics.map((m) => [m.code, m.score, m.band?.en ?? null])).toEqual([
      ['strength_power', null, null],
      ['speed', 44, 'Developing'],
    ]);
  });

  it('is empty before the first analysis reaches the phone', () => {
    expect(performanceView([], [], null)).toEqual({ status: null, metrics: [] });
  });
});
