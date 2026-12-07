import { z } from 'zod';
import { CASE_STATES } from '@khel/core';

const state = z.enum(CASE_STATES);

export const caseQuery = z.object({
  state: z.union([z.enum(['open', 'closed']), state]).optional(),
  type: z.string().max(60).optional(),
  mine: z.stringbool().optional(),
  athleteId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

export const caseView = z.object({
  id: z.uuid(),
  type: z.string(),
  state,
  severity: z.string(),
  subjectType: z.string(),
  subjectId: z.uuid(),
  athleteId: z.uuid().nullable(),
  athleteName: z.string().nullable(),
  athleteNameHi: z.string().nullable(),
  humanId: z.string().nullable(),
  institutionId: z.uuid().nullable(),
  institutionName: z.string().nullable(),
  institutionNameHi: z.string().nullable(),
  typeName: z.string().nullable(),
  typeNameHi: z.string().nullable(),
  reasonEn: z.string(),
  reasonHi: z.string(),
  ownerUserId: z.uuid().nullable(),
  ownerName: z.string().nullable(),
  ownerRole: z.string(),
  escalationLevel: z.number(),
  deadlineAt: z.date(),
  snoozedUntil: z.date().nullable(),
  outcomeCode: z.string().nullable(),
  dismissReasonCode: z.string().nullable(),
  usefulness: z.enum(['useful', 'not_useful']).nullable(),
  createdAt: z.date(),
  closedAt: z.date().nullable(),
  version: z.number(),
  repeats: z.number(),
  overdue: z.boolean(),
});

export const caseDetail = caseView.extend({
  evidence: z.record(z.string(), z.unknown()),
  ruleVersion: z.number(),
  definitionEn: z.string(),
  definitionHi: z.string(),
  hasFollowUpResult: z.boolean(),
  maxSnoozeDays: z.number(),
  events: z.array(
    z.object({
      id: z.uuid(),
      kind: z.string(),
      fromState: z.string().nullable(),
      toState: z.string().nullable(),
      note: z.string().nullable(),
      data: z.record(z.string(), z.unknown()).nullable(),
      byName: z.string().nullable(),
      at: z.date(),
    }),
  ),
  interventions: z.array(
    z.object({
      id: z.uuid(),
      typeCode: z.string(),
      ownerName: z.string().nullable(),
      dueOn: z.string().nullable(),
      notes: z.string().nullable(),
      followUpOn: z.string().nullable(),
      followUpResultId: z.uuid().nullable(),
      status: z.enum(['planned', 'done', 'cancelled']),
      createdAt: z.date(),
      version: z.number(),
    }),
  ),
});

export const caseSaved = z.object({
  id: z.uuid(),
  state,
  version: z.number(),
  snoozedUntil: z.date().nullable().optional(),
});

export const ruleView = z.object({
  id: z.uuid(),
  type: z.string(),
  version: z.number(),
  enabled: z.boolean(),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  ownerRole: z.string(),
  deadlineDays: z.number(),
  nameEn: z.string(),
  nameHi: z.string(),
  definitionEn: z.string(),
  definitionHi: z.string(),
  precision: z.number().nullable(),
  useful: z.number(),
  notUseful: z.number(),
  open: z.number(),
  closed: z.number(),
});

export const evaluateSummary = z.object({
  asOf: z.string(),
  types: z.record(
    z.string(),
    z.object({ candidates: z.number(), opened: z.number(), suppressed: z.number() }),
  ),
});

export const simulationView = z.object({
  type: z.string(),
  from: z.string(),
  to: z.string(),
  current: z.object({ alerts: z.number(), subjects: z.number() }),
  proposed: z.object({ alerts: z.number(), subjects: z.number() }),
  points: z.array(z.object({ asOf: z.string(), current: z.number(), proposed: z.number() })),
});
