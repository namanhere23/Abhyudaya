import { z } from 'zod';
import {
  COACH_REQUEST_TYPES,
  isoDateSchema,
  PLAN_ACTION_STATUSES,
  PLAN_ACTION_TYPES,
  PLAN_STATUSES,
} from '@khel/core';
import { coachDetail } from '../registry/schemas';

const num = z.number().nullable();
const CATEGORIES = ['above', 'as_expected', 'below', 'insufficient'] as const;
const category = z.enum(CATEGORIES);
const counts = z.object({
  above: z.number(),
  as_expected: z.number(),
  below: z.number(),
  insufficient: z.number(),
});

export const runQuery = z.object({ periodEnd: isoDateSchema.optional() });
export const runResult = z.array(
  z.object({
    periodEnd: z.string(),
    windowStart: z.string(),
    units: z.number(),
    categories: counts,
    model: z
      .object({
        sigma: z.number(),
        tauCoach: z.number(),
        tauInstitution: z.number(),
        beta: z.record(z.string(), z.number()),
        covariates: z.array(z.string()),
        iterations: z.number(),
        converged: z.boolean(),
        observations: z.number(),
      })
      .nullable(),
  }),
);

export const meResult = z.object({ coachId: z.uuid() });

export const profileView = z.object({
  coach: coachDetail,
  windows: z.object({ activityDays: z.number(), coverageDays: z.number() }),
  squads: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      sportId: z.uuid(),
      sportName: z.string(),
      sportNameHi: z.string(),
      institutionName: z.string(),
      role: z.enum(['head', 'assistant']),
      validFrom: z.string(),
      athletes: z.number(),
    }),
  ),
  athletes: z.number(),
  logging: z.object({ expected: z.number(), logged: z.number(), rate: num }),
  attendance: z.object({ marks: z.number(), rate: num }),
  testCoverage: z.object({ tested: z.number(), athletes: z.number(), rate: num }),
  statusMix: z.record(z.string(), z.number()),
  metrics: z.array(
    z.object({
      code: z.string(),
      nameEn: z.string(),
      nameHi: z.string(),
      latestMean: z.number(),
      meanChange: num,
      n: z.number(),
    }),
  ),
});

const figures = z
  .object({
    estimate: num,
    lower: num,
    upper: num,
    probabilityAbove: num,
    category,
    influenceFlipped: z.boolean(),
  })
  .nullable();

export const reviewView = z.object({
  coachId: z.uuid(),
  own: z.boolean(),
  periods: z.array(
    z.object({
      periodEnd: z.string(),
      sportId: z.uuid().nullable(),
      sportName: z.string().nullable(),
      sportNameHi: z.string().nullable(),
      shown: z.boolean(),
      insufficientReasons: z.array(z.enum(['few_athletes', 'short_exposure'])),
      nAthletes: z.number(),
      exposureMonths: z.number(),
      retention: num,
      attendance: num,
      context: z.object({
        athletes: z.number(),
        baselineMean: num,
        shareBelowAverage: num,
        ageMean: num,
        ageMin: num,
        ageMax: num,
        facilityIndex: num,
        groupSize: num,
        windowStart: z.string(),
      }),
      descriptive: figures,
      index: figures,
      modelVersion: z.string(),
      sharedAt: z.date().nullable(),
      shared: z.boolean(),
    }),
  ),
  notes: z.array(
    z.object({ id: z.uuid(), periodEnd: z.string().nullable(), text: z.string(), createdAt: z.date() }),
  ),
});

const limits = z.array(
  z.object({
    n: z.number(),
    bands: z.array(z.object({ level: z.number(), lower: z.number(), upper: z.number() })),
  }),
);

export const funnelQuery = z.object({ periodEnd: isoDateSchema.optional(), sportId: z.uuid().optional() });
export const funnelView = z.object({
  periodEnd: z.string().nullable(),
  points: z.array(
    z.object({
      coachId: z.uuid(),
      humanId: z.string(),
      nameEn: z.string(),
      nameHi: z.string().nullable(),
      sportId: z.uuid().nullable(),
      sportName: z.string().nullable(),
      sportNameHi: z.string().nullable(),
      n: z.number(),
      y: z.number(),
      estimate: num,
      lower: num,
      upper: num,
      category,
    }),
  ),
  limits,
  counts,
});

export const positionView = z.object({
  periodEnd: z.string().nullable(),
  own: z.array(
    z.object({
      sportId: z.uuid().nullable(),
      sportName: z.string().nullable(),
      sportNameHi: z.string().nullable(),
      n: z.number(),
      y: num,
      estimate: num,
      lower: num,
      upper: num,
      category,
    }),
  ),
  /** Other coaches: no names, no ids. */
  others: z.array(z.strictObject({ n: z.number(), y: z.number() })),
  limits,
});

export const historyView = z.object({
  index: z.array(
    z.object({
      periodEnd: z.string(),
      sportId: z.uuid().nullable(),
      sportName: z.string().nullable(),
      sportNameHi: z.string().nullable(),
      estimate: num,
      lower: num,
      upper: num,
      category,
    }),
  ),
  metrics: z.array(
    z.object({
      code: z.string(),
      nameEn: z.string(),
      nameHi: z.string(),
      asOf: z.string(),
      mean: z.number(),
      n: z.number(),
    }),
  ),
});

export const shareParams = z.object({ id: z.uuid(), periodEnd: isoDateSchema });
export const shareResult = z.object({ shared: z.number() });
export const created = z.object({ id: z.uuid() });

export const planView = z.array(
  z.object({
    id: z.uuid(),
    reviewPeriodEnd: z.string(),
    agreedOn: z.string().nullable(),
    status: z.enum(PLAN_STATUSES),
    actions: z.array(
      z.object({
        id: z.uuid(),
        type: z.enum(PLAN_ACTION_TYPES),
        description: z.string(),
        ownerUserId: z.uuid().nullable(),
        ownerName: z.string().nullable(),
        dueOn: z.string(),
        status: z.enum(PLAN_ACTION_STATUSES),
        completedOn: z.string().nullable(),
        overdue: z.boolean(),
      }),
    ),
  }),
);
export const planCreated = z.object({ id: z.uuid(), actions: z.number() });
export const actionSaved = z.object({
  id: z.uuid(),
  status: z.enum(PLAN_ACTION_STATUSES),
  planCompleted: z.boolean(),
});
export const overdueView = z.array(
  z.object({
    id: z.uuid(),
    planId: z.uuid(),
    coachId: z.uuid(),
    coachHumanId: z.string(),
    coachNameEn: z.string(),
    coachNameHi: z.string().nullable(),
    type: z.enum(PLAN_ACTION_TYPES),
    description: z.string(),
    ownerName: z.string().nullable(),
    dueOn: z.string(),
  }),
);

const REQUEST_STATUSES = ['submitted', 'approved', 'rejected'] as const;
export const requestQuery = z.object({ status: z.enum(REQUEST_STATUSES).optional() });
export const requestSaved = z.object({ id: z.uuid(), status: z.enum(REQUEST_STATUSES) });
export const requestView = z.array(
  z.object({
    id: z.uuid(),
    coachId: z.uuid(),
    coachHumanId: z.string(),
    coachNameEn: z.string(),
    coachNameHi: z.string().nullable(),
    decidedByName: z.string().nullable(),
    type: z.enum(COACH_REQUEST_TYPES),
    justification: z.string(),
    status: z.enum(REQUEST_STATUSES),
    decisionReason: z.string().nullable(),
    decidedAt: z.date().nullable(),
    createdAt: z.date(),
    dueAt: z.date(),
    overdue: z.boolean(),
  }),
);

const surveyItem = z.object({ code: z.string(), textEn: z.string(), textHi: z.string() });
export const surveyOpened = z.object({ opened: z.number(), skipped: z.number() });
export const surveyResults = z.object({
  minResponses: z.number(),
  items: z.array(surveyItem),
  surveys: z.array(
    z.object({
      id: z.uuid(),
      term: z.string(),
      opensOn: z.string(),
      closesOn: z.string(),
      n: z.number(),
      hidden: z.boolean(),
      items: z.array(z.object({ code: z.string(), mean: z.number(), distribution: z.array(z.number()) })),
    }),
  ),
});
export const mySurveys = z.object({
  items: z.array(surveyItem),
  surveys: z.array(
    z.object({
      id: z.uuid(),
      term: z.string(),
      closesOn: z.string(),
      coachId: z.uuid(),
      coachNameEn: z.string(),
      coachNameHi: z.string().nullable(),
    }),
  ),
});
export const responseSaved = z.object({ surveyId: z.uuid(), recorded: z.boolean() });
