import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { reportGenerated, reportJobs, reportRequest, scheduleInput, scheduleView } from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Report centre (PRD S11, FR-DSH-04): generate, list, download and schedule standard reports. */
export async function reportRoutes(app: FastifyInstance) {
  const { reports } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['reports'];

  r.post('/reports', {
    schema: {
      tags,
      summary: 'Generate a standard report now (bilingual PDF, watermarked)',
      body: reportRequest,
      response: { 201: reportGenerated },
      security,
    },
    config: { permission: 'reports.generate', audit: { object: 'report_job', action: 'reports.generate' } },
    handler: async (req, reply) => {
      const out = await reports.generate(req.user!, req.body);
      req.auditContext = { objectId: out.job.id, details: { kind: req.body.kind, period: out.job.period } };
      return reply
        .code(201)
        .send({ id: out.job.id, status: out.job.status, period: out.job.period, fileName: out.fileName });
    },
  });

  r.get('/reports', {
    schema: { tags, summary: 'Reports you generated or scheduled', response: { 200: reportJobs }, security },
    config: { permission: 'reports.generate' },
    handler: async (req) => reports.list(req.user!),
  });

  r.get('/reports/:id/file', {
    schema: { tags, summary: 'Download a ready report (PDF)', params: idParams, security },
    config: {
      permission: 'reports.generate',
      audit: { object: 'report_job', action: 'reports.download', sensitive: true },
    },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id };
      const f = await reports.download(req.user!, req.params.id);
      return reply
        .header('content-type', f.mimeType)
        .header('content-disposition', `attachment; filename="${f.fileName.replace(/[^\w.-]/g, '_')}"`)
        .header('cache-control', 'no-store')
        .send(Buffer.from(f.bytes));
    },
  });

  r.get('/report-schedules', {
    schema: { tags, summary: 'Your active report schedules', response: { 200: scheduleView }, security },
    config: { permission: 'reports.generate' },
    handler: async (req) => reports.schedules(req.user!),
  });

  r.post('/report-schedules', {
    schema: {
      tags,
      summary: 'Send a report by email after each month or quarter ends',
      body: scheduleInput,
      response: { 201: z.object({ id: z.uuid() }) },
      security,
    },
    config: {
      permission: 'reports.generate',
      audit: { object: 'report_schedule', action: 'reports.schedule' },
    },
    handler: async (req, reply) => {
      const row = await reports.schedule(req.user!, req.body);
      req.auditContext = { objectId: row.id, details: { kind: req.body.kind } };
      return reply.code(201).send(row);
    },
  });

  r.delete('/report-schedules/:id', {
    schema: {
      tags,
      summary: 'Stop one of your schedules',
      params: idParams,
      response: { 200: z.object({ id: z.uuid(), active: z.boolean() }) },
      security,
    },
    config: {
      permission: 'reports.generate',
      audit: { object: 'report_schedule', action: 'reports.unschedule' },
    },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return reports.unschedule(req.user!, req.params.id);
    },
  });
}
