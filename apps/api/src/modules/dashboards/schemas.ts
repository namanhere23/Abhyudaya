import { z } from 'zod';
import { NODE_LEVELS } from './nodes';

const num = z.number().nullable();
const level = z.enum(NODE_LEVELS);

export const summaryQuery = z.object({
  level: level.optional(),
  id: z.uuid().optional(),
  period: z.string().max(10).optional(),
});

const nodeRef = z.object({
  level,
  id: z.string().nullable(),
  name: z.string(),
  nameHi: z.string().nullable(),
});
const period = z.object({
  kind: z.enum(['month', 'quarter']),
  key: z.string(),
  from: z.string(),
  to: z.string(),
});

export const summaryView = z.object({
  node: nodeRef,
  path: z.array(nodeRef),
  childLevel: z.enum([...NODE_LEVELS, 'athlete']),
  period,
  previousPeriod: period,
  dataAsOf: z.string().nullable(),
  generatedAt: z.string(),
  kpis: z.array(
    z.object({
      code: z.string(),
      nameEn: z.string(),
      nameHi: z.string(),
      definitionEn: z.string(),
      definitionHi: z.string(),
      unit: z.string(),
      better: z.string().nullable(),
      value: num,
      previous: num,
      change: num,
      trend: z.enum(['better', 'worse', 'same']).nullable(),
    }),
  ),
  statusMix: z.record(z.string(), z.number()),
  children: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      nameHi: z.string().nullable(),
      athletes: z.number(),
      tested: z.number(),
      withStatus: z.number(),
      stalled: z.number(),
      onTrack: z.number(),
      testCoverage: num,
      attendanceRate: num,
      openCases: z.number(),
      dqScore: num,
      facilityIndex: num,
      status: z.string().nullable(),
    }),
  ),
  funnelLevels: z.array(z.number()),
  trends: z.array(
    z.object({
      period: z.string(),
      testCoverage: num,
      stalledRate: num,
      attendanceRate: num,
      caseOnTime: num,
    }),
  ),
  pipeline: z.object({
    signals: z.number(),
    watchlist: z.number(),
    invited: z.number(),
    nominated: z.number(),
    selected: z.number(),
  }),
  relativeAge: z.object({ q1: z.number(), q2: z.number(), q3: z.number(), q4: z.number() }),
  deadlines: z.object({ closed: z.number(), onTime: z.number(), open: z.number(), overdue: z.number() }),
  metrics: z.array(
    z.object({ code: z.string(), nameEn: z.string(), nameHi: z.string(), mean: z.number(), n: z.number() }),
  ),
  map: z
    .object({
      districts: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          nameHi: z.string().nullable(),
          lat: num,
          lng: num,
          athletes: z.number(),
          testCoverage: num,
          stalledRate: num,
        }),
      ),
      breaks: z.object({ testCoverage: z.array(z.number()), stalledRate: z.array(z.number()) }),
    })
    .nullable(),
  institution: z
    .object({
      untested: z.number(),
      upcomingEvents: z.array(
        z.object({ id: z.string(), name: z.string(), on: z.string(), status: z.string() }),
      ),
      facilities: z.object({
        index: num,
        items: z.number(),
        poor: z.number(),
        inspectionsDue: z.number(),
        missing: z.array(z.string()),
      }),
    })
    .nullable(),
});

/* -------------------------------- saved views -------------------------------- */

export const savedViewInput = z.object({
  name: z.string().trim().min(1).max(80),
  path: z.string().startsWith('/').max(200),
  filters: z.record(z.string(), z.unknown()).default({}),
  isDefault: z.boolean().default(false),
});

export const savedView = z.object({
  id: z.uuid(),
  name: z.string(),
  path: z.string(),
  filters: z.record(z.string(), z.unknown()),
  isDefault: z.boolean(),
  createdAt: z.string(),
});
export const savedViewList = z.array(savedView);
