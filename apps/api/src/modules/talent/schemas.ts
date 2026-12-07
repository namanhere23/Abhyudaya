import { z } from 'zod';
import { SELECTION_DECISIONS, SEXES, WATCHLIST_ACTIONS } from '@khel/core';

const num = z.number().nullable();
const components = z.record(z.string(), num);

export const watchlistQuery = z.object({
  sportId: z.uuid().optional(),
  sex: z.enum(SEXES).optional(),
  ageMin: z.coerce.number().min(0).max(60).optional(),
  ageMax: z.coerce.number().min(0).max(60).optional(),
  districtId: z.uuid().optional(),
  institutionId: z.uuid().optional(),
  minSignal: z.coerce.number().min(0).max(100).optional(),
  flag: z.string().max(40).optional(),
});

export const watchlistEntry = z.object({
  athleteId: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  sex: z.string(),
  age: z.number(),
  sportName: z.string().nullable(),
  sportNameHi: z.string().nullable(),
  institutionName: z.string().nullable(),
  institutionNameHi: z.string().nullable(),
  districtId: z.uuid().nullable(),
  districtName: z.string().nullable(),
  signal: num,
  lower: num,
  upper: num,
  components,
  flags: z.array(z.string()),
  relativeAgeQuarter: num,
  maturityCategory: z.string().nullable(),
  trainingAgeYears: num,
  computedOn: z.string().nullable(),
  nominations: z.number(),
  lastAction: z.string().nullable(),
  lastActionAt: z.date().nullable(),
  verified: z.number(),
  unverified: z.number(),
});

const makeupRow = z.object({
  key: z.string(),
  pool: z.number(),
  poolShare: z.number(),
  shortlist: z.number(),
  shortlistShare: z.number(),
  gap: z.number(),
});
export const makeupView = z.object({
  basis: z.enum(['decisions', 'top_signal', 'watchlist']).optional(),
  pool: z.number(),
  shortlist: z.number(),
  makeup: z.record(z.string(), z.array(makeupRow)),
});

export const evidenceView = z.object({
  athlete: z.object({
    id: z.uuid(),
    humanId: z.string(),
    nameEn: z.string(),
    nameHi: z.string().nullable(),
    sex: z.string(),
    dob: z.string(),
    age: z.number(),
    sportName: z.string().nullable(),
    sportNameHi: z.string().nullable(),
    institutionName: z.string().nullable(),
    districtName: z.string().nullable(),
  }),
  latest: z
    .object({
      computedOn: z.string(),
      signal: z.number(),
      lower: z.number(),
      upper: z.number(),
      flags: z.array(z.string()),
      components,
      relativeAgeQuarter: num,
      maturityCategory: z.string().nullable(),
      trainingAgeYears: num,
      version: z.string(),
    })
    .nullable(),
  history: z.array(
    z.object({
      computedOn: z.string(),
      signal: z.number(),
      lower: z.number(),
      upper: z.number(),
      flags: z.array(z.string()),
    }),
  ),
  weights: z.record(z.string(), z.unknown()),
  progressCycles: z.array(z.number()),
  tests: z.array(
    z.object({
      testCode: z.string(),
      nameEn: z.string(),
      nameHi: z.string(),
      measuredOn: z.string(),
      value: z.number(),
      unit: z.string(),
      percentile: num,
      exceptional: z.boolean(),
      verification: z.string(),
      counted: z.boolean(),
    }),
  ),
  competitions: z.array(
    z.object({
      id: z.uuid(),
      competitionName: z.string(),
      startOn: z.string(),
      eventName: z.string(),
      rank: num,
      percentile: num,
      verification: z.string(),
      weight: z.number(),
    }),
  ),
  nominations: z.array(
    z.object({
      id: z.uuid(),
      reason: z.string(),
      status: z.string(),
      byName: z.string().nullable(),
      createdAt: z.date(),
      dueAt: z.date(),
    }),
  ),
  actions: z.array(
    z.object({
      id: z.uuid(),
      action: z.string(),
      reason: z.string(),
      byName: z.string().nullable(),
      createdAt: z.date(),
    }),
  ),
});

export const runSummary = z.object({
  computedOn: z.string(),
  athletes: z.number(),
  signals: z.number(),
  watchlist: z.number(),
  version: z.string(),
});

export const nominationQuery = z.object({
  status: z.enum(['open', 'pending', 'acknowledged', 'escalated']).optional(),
});
export const nominationView = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  institutionName: z.string().nullable(),
  reason: z.string(),
  status: z.enum(['pending', 'acknowledged', 'escalated']),
  byName: z.string().nullable(),
  createdAt: z.date(),
  dueAt: z.date(),
  acknowledgedAt: z.date().nullable(),
  overdue: z.boolean(),
});
export const nominationSaved = z.object({ id: z.uuid(), status: z.string(), dueAt: z.date().optional() });
export const reviewSaved = z.object({
  id: z.uuid(),
  action: z.enum(WATCHLIST_ACTIONS),
  createdAt: z.date(),
  acknowledged: z.number(),
});

const snapshot = z.object({
  age: z.number(),
  sex: z.string(),
  districtId: z.string().nullable(),
  districtName: z.string().nullable(),
  signal: num,
  lower: num,
  upper: num,
  components,
  flags: z.array(z.string()),
  relativeAgeQuarter: z.number(),
  maturityCategory: z.string().nullable(),
  trainingAgeYears: num,
  tests: z.record(z.string(), z.number()),
  bestCompetitionPercentile: num,
  nominated: z.boolean(),
});

export const selectionSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  nameHi: z.string().nullable(),
  sportName: z.string(),
  sportNameHi: z.string(),
  ageMin: z.number(),
  ageMax: z.number(),
  sex: z.string().nullable(),
  intake: z.number(),
  status: z.string(),
  closesOn: z.string().nullable(),
  candidates: z.number(),
  decided: z.number(),
  panelExpiresAt: z.date().nullable(),
});

export const candidateView = z.object({
  id: z.uuid(),
  maskedCode: z.string(),
  athleteId: z.uuid().nullable(),
  name: z.string().nullable(),
  nameHi: z.string().nullable(),
  humanId: z.string().nullable(),
  source: z.string(),
  snapshot,
  trialScores: z.record(z.string(), z.number()),
  decision: z.enum(SELECTION_DECISIONS).nullable(),
  decisionReason: z.string().nullable(),
  decidedAt: z.date().nullable(),
  notifiedAt: z.date().nullable(),
});

export const selectionDetail = z.object({
  id: z.uuid(),
  name: z.string(),
  nameHi: z.string().nullable(),
  sportId: z.uuid(),
  sportName: z.string(),
  sportNameHi: z.string(),
  ageMin: z.number(),
  ageMax: z.number(),
  sex: z.string().nullable(),
  intake: z.number(),
  status: z.string(),
  closesOn: z.string().nullable(),
  criteria: z.record(z.string(), z.unknown()),
  canManage: z.boolean(),
  masked: z.boolean(),
  compareLimits: z.object({ min: z.number(), max: z.number() }),
  panelExpiresAt: z.date().nullable(),
  panel: z.array(
    z.object({ id: z.uuid(), userId: z.uuid(), name: z.string(), expiresAt: z.date(), active: z.boolean() }),
  ),
  candidates: z.array(candidateView),
});

export const selectionQuery = z.object({ unmask: z.stringbool().optional() });
export const compareQuery = z.object({ ids: z.string().min(1).max(400) });
export const compareView = z.array(
  z.object({
    id: z.uuid(),
    maskedCode: z.string(),
    snapshot,
    trialScores: z.record(z.string(), z.number()),
    decision: z.enum(SELECTION_DECISIONS).nullable(),
  }),
);
export const idSaved = z.object({ id: z.uuid(), status: z.string().optional() });
export const poolBuilt = z.object({ candidates: z.number() });
export const eligiblePanelView = z.array(
  z.object({
    userId: z.uuid(),
    name: z.string(),
    title: z.string(),
    onPanel: z.boolean(),
    conflict: z.enum(['staff', 'coach']).nullable(),
  }),
);
export const panelSaved = z.object({ id: z.uuid(), expiresAt: z.date() });
export const decisionSaved = z.object({
  id: z.uuid(),
  decision: z.enum(SELECTION_DECISIONS).nullable(),
  maskedCode: z.string(),
});
export const finalized = z.object({ status: z.literal('decided'), notified: z.number() });
export const trialScoresSaved = z.object({ id: z.uuid(), trialScores: z.record(z.string(), z.number()) });

export const trialSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  nameHi: z.string().nullable(),
  sportName: z.string(),
  heldOn: z.string(),
  venue: z.string().nullable(),
  status: z.string(),
  districtName: z.string().nullable(),
  prospects: z.number(),
});
export const trialDetail = z.object({
  id: z.uuid(),
  name: z.string(),
  nameHi: z.string().nullable(),
  sportId: z.uuid(),
  districtId: z.uuid().nullable(),
  venue: z.string().nullable(),
  heldOn: z.string(),
  batteryCode: z.string().nullable(),
  status: z.string(),
  tests: z.array(
    z.object({
      testCode: z.string(),
      direction: z.enum(['higher', 'lower']),
      nameEn: z.string(),
      nameHi: z.string(),
      unit: z.string(),
    }),
  ),
  prospects: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      nameHi: z.string().nullable(),
      dateOfBirth: z.string(),
      sex: z.string(),
      consentMethod: z.string(),
      talentPoolOptIn: z.boolean(),
      results: z.record(z.string(), z.number()),
      score: num,
      meritRank: num,
      purgeAfter: z.string(),
    }),
  ),
});
export const prospectSaved = z.object({ id: z.uuid(), purgeAfter: z.string() });
export const prospectScored = z.object({
  id: z.uuid(),
  score: num,
  results: z.record(z.string(), z.number()),
  percentiles: z.record(z.string(), z.number()),
});
export const published = z.object({ status: z.literal('published'), ranked: z.number() });
