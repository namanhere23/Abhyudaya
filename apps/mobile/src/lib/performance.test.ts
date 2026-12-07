import { describe, expect, it } from 'vitest';
import type { SyncReferencePack } from '@khel/core';
import { goalsView, metricHistory, performanceView } from './performance';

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

describe('metric history and goals on the phone', () => {
  it('lists a metric by cycle, oldest first', () => {
    expect(
      metricHistory(
        [
          { id: 'b', athleteId: 'a', metricCode: 'speed', asOf: '2026-11-21', score: 44, band: 'developing' },
          { id: 'a', athleteId: 'a', metricCode: 'speed', asOf: '2026-07-04', score: 61, band: 'strong' },
          { id: 'c', athleteId: 'a', metricCode: 'endurance', asOf: '2026-07-04', score: 50, band: 'strong' },
        ],
        'speed',
      ).map((h) => h.score),
    ).toEqual([61, 44]);
  });

  const goal = {
    id: 'g1',
    athleteId: 'a',
    kind: 'test',
    titleEn: 'Faster 50 m',
    titleHi: null,
    testCode: 'SPRINT_50M',
    metricCode: null,
    baselineValue: 8.2,
    targetValue: 7.6,
    unit: 's',
    direction: 'lower' as const,
    startOn: '2026-07-01',
    targetDate: '2027-07-01',
    status: 'active',
  };
  const results = [
    { testCode: 'SPRINT_50M', value: 7.9, measuredOn: '2026-11-01', status: 'valid' },
    { testCode: 'SPRINT_50M', value: 7.5, measuredOn: '2026-12-01', status: 'valid', superseded: true },
    { testCode: 'SPRINT_50M', value: 7.0, measuredOn: '2026-12-02', status: 'invalid' },
  ];

  it('computes goal progress from the latest current valid result, with the server maths', () => {
    const [g] = goalsView(
      [goal, { ...goal, id: 'g2', status: 'achieved' }],
      results,
      [],
      reference,
      '2027-01-01',
    );
    expect(g!.progress).toMatchObject({ current: 7.9, percent: 50, onSchedule: null });
    const withTolerance = {
      ...reference,
      settings: { ...reference.settings, 'goals.schedule_tolerance': 15 },
    };
    expect(
      goalsView([goal], results, [], withTolerance as SyncReferencePack, '2027-01-01')[0]!.progress
        .onSchedule,
    ).toBe(true);
  });
});
