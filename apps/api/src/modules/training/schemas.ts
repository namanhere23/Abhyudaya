import { z } from 'zod';
import { ATTENDANCE_STATUSES } from '@khel/core';

const approval = z.enum(['not_required', 'pending', 'approved', 'rejected']);
const mark = z.object({
  status: z.enum(ATTENDANCE_STATUSES),
  reason: z.string().nullable(),
  rpe: z.number().nullable(),
});

export const sessionRow = z.object({
  id: z.uuid(),
  squadId: z.uuid(),
  squadName: z.string(),
  institutionName: z.string(),
  sessionDate: z.string(),
  startTime: z.string().nullable(),
  actualMinutes: z.number(),
  squadRpe: z.number(),
  load: z.number(),
  typeTags: z.array(z.string()),
  source: z.string(),
  approvalStatus: approval,
  present: z.number(),
  marked: z.number(),
  version: z.number(),
});

export const rosterEntry = z.object({
  id: z.uuid(),
  humanId: z.string(),
  nameEn: z.string(),
  nameHi: z.string().nullable(),
  onLeave: z.boolean(),
  canRecord: z.boolean(),
  mark: mark.nullable(),
});

export const sessionDetail = z.object({
  id: z.uuid(),
  squadId: z.uuid(),
  squadName: z.string(),
  sessionDate: z.string(),
  startTime: z.string().nullable(),
  plannedMinutes: z.number().nullable(),
  actualMinutes: z.number(),
  typeTags: z.array(z.string()),
  squadRpe: z.number(),
  load: z.number(),
  notes: z.string().nullable(),
  source: z.string(),
  approvalStatus: approval,
  version: z.number(),
  roster: z.array(rosterEntry),
  late: z.boolean(),
  canEdit: z.boolean(),
  canApprove: z.boolean(),
});

export const historyEntry = z.object({
  at: z.string(),
  action: z.string(),
  actorRole: z.string().nullable(),
  actorName: z.string().nullable(),
  athleteName: z.string().nullable(),
  athleteNameHi: z.string().nullable(),
  details: z.record(z.string(), z.unknown()),
});

const slot = z.object({ weekday: z.number(), start: z.string(), minutes: z.number() });
export const todaySchema = z.object({
  date: z.string(),
  squads: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      institutionName: z.string(),
      athleteCount: z.number(),
      scheduled: z.array(slot),
      sessions: z.array(
        z.object({
          id: z.uuid(),
          startTime: z.string().nullable(),
          actualMinutes: z.number(),
          approvalStatus: approval,
          present: z.number(),
          marked: z.number(),
        }),
      ),
    }),
  ),
  tasks: z.object({ pendingApprovals: z.number(), openInjuries: z.number(), wellnessFlags: z.number() }),
});

const attendanceSummary = z.object({
  sessions: z.number(),
  attended: z.number(),
  byStatus: z.record(z.string(), z.number()),
  rate: z.number().nullable(),
  streak: z.number(),
});
const loadPoint = z.object({ weekStart: z.string(), load: z.number(), sessions: z.number() });
const flag = z.enum(['streak', 'rate']).nullable();

export const athleteSummarySchema = z.object({
  athleteId: z.uuid(),
  last4Weeks: attendanceSummary,
  season: attendanceSummary.extend({ from: z.string() }),
  flag,
  weeklyLoad: z.array(loadPoint),
  injuryPeriods: z.array(
    z.object({ occurredOn: z.string(), returnedOn: z.string().nullable(), trainingImpact: z.string() }),
  ),
});

export const squadSummarySchema = z.object({
  squadId: z.uuid(),
  from: z.string(),
  to: z.string(),
  sessions: z.number(),
  minutes: z.number(),
  attendanceRate: z.number().nullable(),
  flagged: z.number(),
  athletes: z.array(
    attendanceSummary.extend({
      id: z.uuid(),
      humanId: z.string(),
      nameEn: z.string(),
      nameHi: z.string().nullable(),
      flag,
    }),
  ),
  weeklyLoad: z.array(loadPoint),
});

export const institutionSummarySchema = z.object({
  institutionId: z.uuid(),
  from: z.string(),
  to: z.string(),
  squads: z.array(
    z.object({
      squadId: z.uuid(),
      name: z.string(),
      sessions: z.number(),
      minutes: z.number(),
      load: z.number(),
      attendanceRate: z.number().nullable(),
      flagged: z.number(),
    }),
  ),
});

const masked = { maskedFields: z.array(z.string()).optional() };
export const injuryView = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  occurredOn: z.string(),
  bodyArea: z.string(),
  type: z.string(),
  trainingImpact: z.enum(['full', 'modified', 'none']),
  expectedReturnOn: z.string().nullable(),
  returnedOn: z.string().nullable(),
  medicalNotes: z.string().nullable(),
  version: z.number(),
  ...masked,
});
export const injuryListItem = injuryView.extend({
  athleteName: z.string(),
  athleteNameHi: z.string().nullable(),
  athleteHumanId: z.string(),
});

export const wellnessView = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  checkinDate: z.string(),
  sleep: z.number(),
  fatigue: z.number(),
  soreness: z.number(),
  stress: z.number(),
  mood: z.number(),
  redFlag: z.boolean(),
  note: z.string().nullable(),
  followedUpAt: z.string().nullable(),
  ...masked,
});

export const voiceDraftSchema = z.object({
  minutes: z.number().nullable(),
  rpe: z.number().nullable(),
  typeTags: z.array(z.string()),
  allPresent: z.boolean(),
  presentCount: z.number().nullable(),
  absentCount: z.number().nullable(),
  marks: z.array(
    z.object({
      athleteId: z.string(),
      status: z.enum(ATTENDANCE_STATUSES),
      reason: z.string().nullable(),
      heard: z.string(),
    }),
  ),
  injuries: z.array(z.object({ athleteId: z.string(), bodyArea: z.string().nullable(), heard: z.string() })),
  ambiguous: z.array(
    z.object({
      heard: z.string(),
      athleteIds: z.array(z.string()),
      status: z.enum(ATTENDANCE_STATUSES).optional(),
      reason: z.string().nullable().optional(),
    }),
  ),
  filled: z.array(z.string()),
  parser: z.string(),
});

export const templateSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  nameHi: z.string(),
  sportId: z.uuid().nullable(),
  typeTags: z.array(z.string()),
  defaultMinutes: z.number(),
  defaultRpe: z.number(),
});
