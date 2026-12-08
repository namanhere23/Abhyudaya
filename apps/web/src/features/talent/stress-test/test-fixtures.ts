import type { ReviewSetup, ReviewRun, SelectionRubric } from '@khel/core';
import type { SelectionDetail } from '@khel/api-client';

export const SELECTION_ID = '0190a000-0000-7000-8000-0000000000f1';
export const RUN_ID = '0190a000-0000-7000-8000-0000000000f2';
export const SOURCE_ID = '0190a000-0000-7000-8000-0000000000f3';
export const root = `/selections/${SELECTION_ID}`;
export const reviewPath = `${root}/stress-tests/${RUN_ID}`;

export const rubric: SelectionRubric = {
  version: 1,
  formula: 'weighted_percentile_v1',
  asOf: '2026-12-08',
  validFrom: '2026-09-01',
  criteria: [
    {
      key: 'speed',
      label: 'Speed',
      basis: 'speed-v1',
      weight: 0.5,
      minWeight: 0.2,
      maxWeight: 0.8,
      minimum: 60,
    },
    {
      key: 'jump',
      label: 'Jump',
      basis: 'jump-v1',
      weight: 0.5,
      minWeight: 0.2,
      maxWeight: 0.8,
      minimum: null,
    },
  ],
};

export const setup = (over: Partial<ReviewSetup> = {}): ReviewSetup => ({
  enabled: true,
  canManage: true,
  open: true,
  revision: 4,
  catalog: [
    { key: 'speed', label: 'Speed', labelHi: 'गति', basis: 'speed-v1' },
    { key: 'jump', label: 'Jump', labelHi: 'कूद', basis: 'jump-v1' },
  ],
  suggestedFrom: rubric.validFrom,
  asOf: rubric.asOf,
  rubric,
  runs: [{ id: RUN_ID, createdAt: '2026-12-08T06:00:00.000Z', status: 'completed', lang: 'en' }],
  ...over,
});

export const run = (over: Partial<ReviewRun> = {}): ReviewRun => ({
  id: RUN_ID,
  createdAt: '2026-12-08T06:00:00.000Z',
  status: 'completed',
  stale: false,
  lang: 'en',
  mode: 'deterministic_only',
  fallback: 'disabled',
  model: null,
  rubric,
  candidates: [
    {
      token: 'C-01',
      category: 'U16',
      decision: 'selected',
      evidence: [
        {
          id: 'e-speed',
          criterionKey: 'speed',
          sourceId: SOURCE_ID,
          sourceVersion: '1',
          measuredOn: '2026-11-03',
          basis: 'speed-v1',
          percentile: 55,
          verified: true,
          superseded: false,
        },
      ],
    },
  ],
  analysis: {
    scores: [{ token: 'C-01', score: 67.5, evidenceIds: ['e-speed'] }],
    findings: [
      {
        id: 'minimum:01',
        kind: 'minimum_not_met',
        candidates: ['C-01'],
        criterionKey: 'speed',
        evidenceIds: ['e-speed'],
        values: [55, 60],
      },
    ],
    totalFindings: 1,
    truncated: false,
    rubricVersion: 1,
  },
  advice: [],
  responses: [],
  reviewedAt: null,
  reviewedReason: null,
  ...over,
});

export const selection: SelectionDetail = {
  id: SELECTION_ID,
  name: 'Sports hostel intake 2027',
  nameHi: null,
  sportId: 'sp',
  sportName: 'Athletics',
  sportNameHi: 'एथलेटिक्स',
  ageMin: 10,
  ageMax: 14,
  sex: null,
  intake: 4,
  status: 'reviewing',
  closesOn: null,
  criteria: {},
  canManage: false,
  masked: true,
  compareLimits: { min: 2, max: 6 },
  panelExpiresAt: null,
  panel: [],
  candidates: [],
};
