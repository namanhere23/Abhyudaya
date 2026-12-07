import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { decisionInput, exportInput, exportList, exportView, pendingList } from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Exports (FR-DSH-05): request, approve, download; every step audited. */
export async function exportRoutes(app: FastifyInstance) {
  const { exportsService } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['exports'];

  r.post('/exports', {
    schema: {
      tags,
      summary: 'Request an export within your scope; large athlete exports wait for the Directorate',
      body: exportInput,
      response: { 201: exportView },
      security,
    },
    config: { permission: 'data.export', audit: { object: 'export', action: 'exports.request' } },
    handler: async (req, reply) => {
      const row = await exportsService.request(req.user!, req.body);
      req.auditContext = {
        objectId: row.id,
        details: { dataset: row.dataset, rows: row.rowCount, status: row.status },
      };
      return reply.code(201).send(row);
    },
  });

  r.get('/exports', {
    schema: { tags, summary: 'Your exports', response: { 200: exportList }, security },
    config: { permission: 'data.export' },
    handler: async (req) => exportsService.mine(req.user!),
  });

  r.get('/exports/pending', {
    schema: { tags, summary: 'Exports waiting for approval', response: { 200: pendingList }, security },
    config: { permission: 'exports.approve' },
    handler: async (req) => exportsService.pending(req.user!),
  });

  r.post('/exports/:id/decision', {
    schema: {
      tags,
      summary: 'Approve or reject a large export',
      params: idParams,
      body: decisionInput,
      response: { 200: exportView },
      security,
    },
    config: { permission: 'exports.approve', audit: { object: 'export', action: 'exports.decision' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id, details: { decision: req.body.decision } };
      return exportsService.decide(req.user!, req.params.id, req.body.decision === 'approve', req.body.note);
    },
  });

  r.get('/exports/:id/file', {
    schema: { tags, summary: 'Download your export (watermarked CSV or Excel)', params: idParams, security },
    config: {
      permission: 'data.export',
      audit: { object: 'export', action: 'exports.download', sensitive: true },
    },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id };
      const f = await exportsService.download(req.user!, req.params.id);
      return reply
        .header('content-type', f.mimeType)
        .header('content-disposition', `attachment; filename="${f.fileName.replace(/[^\w.-]/g, '_')}"`)
        .header('cache-control', 'no-store')
        .send(Buffer.from(f.bytes));
    },
  });
}
