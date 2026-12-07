import { z } from 'zod';

const num = z.number().nullable();
const subject = z.enum(['athlete', 'coach']);

export const subjectParams = z.object({ type: subject, id: z.uuid() });
export const meResult = z.object({ subjectType: subject, subjectId: z.uuid() });

export const runResult = z.object({
  asOf: z.string(),
  athletes: z.number(),
  coaches: z.number(),
  personalRecords: z.object({ added: z.number(), removed: z.number() }),
  records: z.number(),
  awards: z.number(),
  xpRows: z.number(),
  notified: z.number(),
});

const level = z.object({
  level: z.number(),
  nameEn: z.string(),
  nameHi: z.string(),
  xp: z.number(),
  minXp: z.number(),
  nextMinXp: num,
  nextNameEn: z.string().nullable(),
  nextNameHi: z.string().nullable(),
  progress: z.number(),
});

export const profileView = z.object({
  subjectType: subject,
  subjectId: z.uuid(),
  xp: z.object({ total: z.number(), season: z.number(), seasonStart: z.string() }),
  level: level.nullable(),
  badges: z.array(
    z.object({
      code: z.string(),
      category: z.string(),
      tier: z.enum(['bronze', 'silver', 'gold', 'platinum']),
      icon: z.string(),
      nameEn: z.string(),
      nameHi: z.string(),
      descriptionEn: z.string(),
      descriptionHi: z.string(),
      xp: z.number(),
      repeatable: z.enum(['once', 'per_season', 'per_cycle']),
      milestone: z.boolean(),
      earned: z.boolean(),
      times: z.number(),
      lastAwardedAt: z.date().nullable(),
      unseen: z.boolean(),
      progress: z.object({ current: z.number(), target: z.number() }).nullable(),
    }),
  ),
  streaks: z.array(
    z.object({ kind: z.string(), current: z.number(), best: z.number(), lastEventOn: z.string().nullable() }),
  ),
  recentXp: z.array(z.object({ source: z.string(), xp: z.number(), earnedOn: z.string() })),
  personalRecords: z.array(
    z.object({
      testCode: z.string(),
      nameEn: z.string(),
      nameHi: z.string(),
      unit: z.string(),
      decimals: z.number(),
      direction: z.enum(['higher', 'lower']),
      value: z.number(),
      previousValue: num,
      setOn: z.string(),
      isCurrent: z.boolean(),
    }),
  ),
});

export const seenResult = z.object({ seen: z.number() });

const gap = { gap: z.number(), reached: z.boolean() };
export const insightsView = z.object({
  athleteId: z.uuid(),
  ageCategory: z.string(),
  sex: z.string(),
  seasonStart: z.string(),
  tests: z.array(
    z.object({
      testCode: z.string(),
      nameEn: z.string(),
      nameHi: z.string(),
      unit: z.string(),
      decimals: z.number(),
      direction: z.enum(['higher', 'lower']),
      best: z.object({ value: z.number(), on: z.string() }),
      records: z.array(
        z.object({
          scopeLevel: z.string(),
          value: z.number(),
          holderName: z.string().nullable(),
          held: z.boolean(),
          setOn: z.string().nullable(),
          source: z.string(),
          ...gap,
        }),
      ),
      category: z.object({ participants: z.number(), percentile: num, best: z.number(), ...gap }),
    }),
  ),
});

export const definitionsView = z.object({
  ageCategories: z.array(z.string()),
  boards: z.array(
    z.object({
      code: z.string(),
      subjectType: subject,
      nameEn: z.string(),
      nameHi: z.string(),
      descriptionEn: z.string(),
      descriptionHi: z.string(),
      measure: z.enum(['test', 'metric', 'improvement', 'xp', 'coach_index']),
      measureCode: z.string().nullable(),
      scopeLevels: z.array(z.string()),
      period: z.enum(['season', 'quarter', 'all_time']),
      minParticipants: z.number(),
      verifiedOnly: z.boolean(),
    }),
  ),
});

export const boardParams = z.object({ code: z.string().min(1).max(60) });
export const boardQuery = z.object({
  scopeLevel: z.enum(['institution', 'district', 'state']).optional(),
  scopeId: z.uuid().optional(),
  sportId: z.uuid().optional(),
  ageCategory: z.string().max(10).optional(),
  sex: z.enum(['F', 'M', 'X']).optional(),
});

const boardEntry = z.object({
  rank: z.number(),
  tied: z.boolean(),
  subjectId: z.uuid().nullable(),
  name: z.string(),
  isSelf: z.boolean(),
  value: z.number(),
  lower: num.optional(),
  upper: num.optional(),
  context: z.object({ relativeAgeQuarter: num, maturityCategory: z.string().nullable() }),
});

export const boardView = z.object({
  definition: z.object({
    code: z.string(),
    nameEn: z.string(),
    nameHi: z.string(),
    descriptionEn: z.string(),
    descriptionHi: z.string(),
    measure: z.string(),
    measureCode: z.string().nullable(),
    minParticipants: z.number(),
    verifiedOnly: z.boolean(),
  }),
  scope: z.object({ level: z.string(), id: z.uuid().nullable() }),
  period: z.object({ kind: z.string(), from: z.string(), to: z.string() }),
  category: z.object({ sportId: z.uuid(), ageCategory: z.string(), sex: z.string() }).nullable(),
  unit: z.string(),
  direction: z.enum(['higher', 'lower']),
  decimals: z.number(),
  participants: z.number(),
  hidden: z.boolean(),
  entries: z.array(boardEntry),
  self: boardEntry.nullable(),
  distribution: z.array(z.number()).nullable(),
});
