import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { ValidationError } from '../../../lib/errors';
import type { RegistryServices } from '../routes';
import { IMPORT_KINDS } from './columns';
import { importCapability, ImportService } from './service';

const tags = ['registry: import'];
const security = [{ bearer: [] }];
/** Base64 of a .csv or .xlsx: 5,000 rows of the widest template stay well inside this. */
const BODY_LIMIT = 12 * 1024 * 1024;

const fileBody = z.object({
  filename: z
    .string()
    .trim()
    .min(5)
    .max(200)
    .regex(/\.(csv|xlsx)$/i, 'Upload a .csv or .xlsx file'),
  contentBase64: z.string().min(1),
});

const reportSchema = z.object({
  kind: z.enum(IMPORT_KINDS),
  total: z.number().int(),
  valid: z.number().int(),
  invalidRows: z.number().int(),
  missingColumns: z.array(z.string()),
  unknownColumns: z.array(z.string()),
  errors: z.array(
    z.object({
      row: z.number().int(),
      column: z.string(),
      code: z.string(),
      params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
      message: z.string(),
      messageHi: z.string(),
    }),
  ),
  truncated: z.boolean(),
});

function decode(body: z.infer<typeof fileBody>) {
  const bytes = Buffer.from(body.contentBase64, 'base64');
  if (!bytes.length) throw new ValidationError('The file is empty');
  return { filename: body.filename, bytes };
}

/** Bulk import (FR-REG-09): one template, dry run and commit route per record kind. */
export async function importRoutes(app: FastifyInstance, svc: RegistryServices) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const imports = new ImportService(
    svc.db,
    svc.policy,
    app.services.config,
    {
      athletes: svc.athletes,
      coaches: svc.coaches,
      squads: svc.squads,
      enrolments: svc.enrolments,
      duplicates: svc.duplicates,
    },
    { assessment: app.services.assessment, isDemo: app.services.env.DEMO_MODE },
  );

  for (const kind of IMPORT_KINDS) {
    const permission = importCapability(kind);

    r.get(`/registry/import/${kind}/template`, {
      schema: {
        tags,
        summary: `Download the ${kind} import template`,
        querystring: z.object({ format: z.enum(['csv', 'xlsx']).default('xlsx') }),
        security,
      },
      config: { permission },
      handler: async (req, reply) => {
        const { format } = req.query;
        const bytes = await imports.template(kind, format);
        return reply
          .type(
            format === 'csv'
              ? 'text/csv; charset=utf-8'
              : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          )
          .header('content-disposition', `attachment; filename="khel-pragati-${kind}-template.${format}"`)
          .send(bytes);
      },
    });

    r.post(`/registry/import/${kind}/dry-run`, {
      bodyLimit: BODY_LIMIT,
      schema: {
        tags,
        summary: `Check a ${kind} file without importing it`,
        body: fileBody,
        response: { 200: reportSchema },
        security,
      },
      config: { permission, audit: false },
      handler: async (req) => imports.dryRun(req.user!, kind, decode(req.body)),
    });

    r.post(`/registry/import/${kind}/commit`, {
      bodyLimit: BODY_LIMIT,
      schema: {
        tags,
        summary: `Import a ${kind} file in one transaction`,
        body: fileBody.extend({ acceptPartial: z.boolean().default(false) }),
        response: {
          200: z.object({
            kind: z.enum(IMPORT_KINDS),
            created: z.number().int(),
            skipped: z.number().int(),
            records: z.array(
              z.object({ row: z.number().int(), id: z.uuid(), humanId: z.string().optional() }),
            ),
          }),
        },
        security,
      },
      config: { permission, audit: { object: 'import', action: `import.${kind}` } },
      handler: async (req) => {
        const result = await imports.commit(req.user!, kind, decode(req.body), req.body.acceptPartial);
        req.auditContext = {
          details: { kind, filename: req.body.filename, created: result.created, skipped: result.skipped },
        };
        return result;
      },
    });
  }
}
