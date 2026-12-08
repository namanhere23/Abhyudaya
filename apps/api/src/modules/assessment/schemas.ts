import { z } from 'zod';
import { MEASUREMENT_METHODS, VERIFICATION_STATES } from '@khel/core';

const band = z.object({
  sex: z.array(z.string()).optional(),
  ageMin: z.number(),
  ageMax: z.number(),
  min: z.number(),
  max: z.number(),
});

export const testDefinition = z.object({
  id: z.uuid(),
  testId: z.uuid(),
  testCode: z.string(),
  version: z.number(),
  nameEn: z.string(),
  nameHi: z.string(),
  quality: z.string(),
  unit: z.string(),
  direction: z.enum(['higher', 'lower']),
  decimals: z.number(),
  protocolEn: z.string(),
  protocolHi: z.string(),
  equipment: z.string().nullable(),
  attempts: z.number(),
  scoringRule: z.enum(['best', 'mean', 'last']),
  plausibility: z.array(band),
  typicalError: z.number(),
  minAge: z.number(),
  maxAge: z.number(),
  sportCodes: z.array(z.string()),
  methods: z.array(z.enum(MEASUREMENT_METHODS)),
  isGrowth: z.boolean(),
  videoKind: z.string().nullable(),
  sortOrder: z.number(),
  validFrom: z.string(),
  active: z.boolean(),
});

export const testDetail = z.object({
  current: testDefinition,
  versions: z.array(
    z.object({
      id: z.uuid(),
      version: z.number(),
      validFrom: z.string(),
      createdAt: z.string(),
      results: z.number(),
    }),
  ),
});

export const batteryView = z.object({
  id: z.uuid(),
  code: z.string(),
  nameEn: z.string(),
  nameHi: z.string(),
  sportId: z.uuid().nullable(),
  sportCode: z.string().nullable(),
  sportName: z.string().nullable(),
  sportNameHi: z.string().nullable(),
  sex: z.string().nullable(),
  ageMin: z.number(),
  ageMax: z.number(),
  priority: z.number(),
  active: z.boolean(),
  tests: z.array(z.string()),
});

const status = z.enum(['planned', 'in_progress', 'submitted', 'locked']);
export const eventView = z.object({
  id: z.uuid(),
  institutionId: z.uuid(),
  institutionName: z.string(),
  squadId: z.uuid().nullable(),
  squadName: z.string().nullable(),
  batteryId: z.uuid().nullable(),
  batteryCode: z.string().nullable(),
  batteryName: z.string().nullable(),
  batteryNameHi: z.string().nullable(),
  name: z.string().nullable(),
  scheduledOn: z.string(),
  heldOn: z.string().nullable(),
  surface: z.string().nullable(),
  indoor: z.boolean().nullable(),
  temperatureC: z.number().nullable(),
  timingMethod: z.enum(MEASUREMENT_METHODS).nullable(),
  administratorUserId: z.uuid().nullable(),
  status,
  version: z.number(),
  results: z.number(),
  held: z.number(),
});

const resultStatus = z.enum(['valid', 'absent', 'injured', 'invalid']);
const stationResult = z.object({
  id: z.uuid(),
  measuredOn: z.iso.date(),
  testVersionId: z.uuid(),
  attempts: z.array(z.number()),
  value: z.number().nullable(),
  method: z.enum(MEASUREMENT_METHODS),
  status: resultStatus,
  statusReason: z.string().nullable(),
  exceptional: z.boolean(),
  verification: z.enum(VERIFICATION_STATES),
  confirmedOutlier: z.boolean(),
  supersedesId: z.uuid().nullable(),
});

export const feedbackSettings = z.object({
  outlierTypicalErrors: z.number(),
  exceptionalPercentile: z.number(),
  handTiming: z.record(z.string(), z.number()),
  exceptionalValues: z.record(z.string(), z.number()).optional(),
});

export const normRow = z.object({
  testCode: z.string(),
  sex: z.string(),
  age: z.number(),
  l: z.number(),
  m: z.number(),
  s: z.number(),
  n: z.number(),
  provisional: z.boolean(),
});

export const stationView = z.object({
  retestWindowDays: z.number().int().nonnegative(),
  event: eventView,
  tests: z.array(testDefinition),
  batteries: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      nameEn: z.string(),
      nameHi: z.string(),
      tests: z.array(z.string()),
    }),
  ),
  settings: feedbackSettings,
  norms: z.array(normRow),
  athletes: z.array(
    z.object({
      id: z.uuid(),
      humanId: z.string(),
      nameEn: z.string(),
      nameHi: z.string().nullable(),
      sex: z.string(),
      dateOfBirth: z.string(),
      age: z.number(),
      batteryId: z.uuid().nullable(),
      canRecord: z.boolean(),
      previous: z.record(z.string(), z.number()),
      results: z.record(z.string(), stationResult),
    }),
  ),
});

export const feedbackView = z.object({
  adjustedValue: z.number(),
  band: z.object({ min: z.number(), max: z.number() }).nullable(),
  implausible: z.boolean(),
  change: z.number().nullable(),
  changeTypicalErrors: z.number().nullable(),
  bigChange: z.boolean(),
  percentile: z.number().nullable(),
  provisionalNorm: z.boolean(),
  exceptional: z.boolean(),
  needsConfirmation: z.boolean(),
});

export const savedResult = z.object({
  id: z.uuid(),
  value: z.number().nullable(),
  status: resultStatus,
  exceptional: z.boolean(),
  verification: z.enum(VERIFICATION_STATES),
  created: z.boolean(),
  feedback: feedbackView.nullable(),
});

export const athleteResult = z.object({
  id: z.uuid(),
  eventId: z.uuid().nullable(),
  testCode: z.string(),
  testVersion: z.number(),
  testName: z.string(),
  testNameHi: z.string(),
  direction: z.enum(['higher', 'lower']),
  attempts: z.array(z.number()),
  value: z.number().nullable(),
  unit: z.string(),
  method: z.enum(MEASUREMENT_METHODS),
  measuredOn: z.string(),
  status: resultStatus,
  statusReason: z.string().nullable(),
  exceptional: z.boolean(),
  verification: z.enum(VERIFICATION_STATES),
  hasEvidence: z.boolean(),
  confirmedOutlier: z.boolean(),
  supersedesId: z.uuid().nullable(),
  superseded: z.boolean(),
  createdAt: z.string(),
});

export const heldResult = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  institutionName: z.string().nullable(),
  testCode: z.string(),
  testName: z.string(),
  testNameHi: z.string(),
  value: z.number().nullable(),
  unit: z.string(),
  method: z.enum(MEASUREMENT_METHODS),
  measuredOn: z.string(),
  eventId: z.uuid().nullable(),
  verification: z.enum(VERIFICATION_STATES),
  hasEvidence: z.boolean(),
});

const dueState = z.enum(['never', 'not_due', 'due', 'overdue']);
export const dueView = z.object({
  today: z.string(),
  interval: z.object({ min: z.number(), max: z.number() }),
  alertDays: z.number().nullable(),
  counts: z.object({
    never: z.number(),
    not_due: z.number(),
    due: z.number(),
    overdue: z.number(),
    alert: z.number(),
  }),
  athletes: z.array(
    z.object({
      id: z.uuid(),
      humanId: z.string(),
      nameEn: z.string(),
      nameHi: z.string().nullable(),
      institutionId: z.uuid().nullable(),
      institutionName: z.string().nullable(),
      lastAssessedOn: z.string().nullable(),
      state: dueState,
      daysSince: z.number().nullable(),
      dueFrom: z.string().nullable(),
      alert: z.boolean(),
    }),
  ),
});
