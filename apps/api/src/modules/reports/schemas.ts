import { z } from 'zod';
import { REPORT_KINDS } from './service';

const kind = z.enum(
  Object.keys(REPORT_KINDS) as [keyof typeof REPORT_KINDS, ...(keyof typeof REPORT_KINDS)[]],
);
const lang = z.enum(['en', 'hi']);

export const reportRequest = z.object({
  kind,
  subjectId: z.uuid().optional(),
  period: z.string().max(10).optional(),
  lang: lang.default('en'),
});

export const reportJob = z.object({
  id: z.uuid(),
  kind: z.string(),
  scopeLevel: z.string(),
  scopeId: z.string().nullable(),
  subjectName: z.string().nullable(),
  period: z.string(),
  lang: z.string(),
  status: z.string(),
  error: z.string().nullable(),
  scheduled: z.boolean(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
});
export const reportJobs = z.array(reportJob);
export const reportGenerated = z.object({
  id: z.uuid(),
  status: z.string(),
  period: z.string(),
  fileName: z.string(),
});

export const scheduleInput = z.object({
  kind,
  subjectId: z.uuid().optional(),
  lang: lang.default('en'),
  recipients: z.array(z.email()).min(1).max(20),
});
export const scheduleView = z.array(
  z.object({
    id: z.uuid(),
    kind: z.string(),
    scopeLevel: z.string(),
    scopeId: z.string().nullable(),
    frequency: z.string(),
    lang: z.string(),
    recipients: z.array(z.string()),
    createdAt: z.string(),
  }),
);
