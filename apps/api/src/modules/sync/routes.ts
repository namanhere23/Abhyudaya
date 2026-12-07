import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, asc, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { z } from 'zod';
import {
  addDays,
  isoDate,
  istToday,
  parseSignatureHeader,
  pushSigningInput,
  SYNC_SIGNATURE_HEADER,
  syncPullQuerySchema,
  syncPullResponseSchema,
  syncPushRequestSchema,
  syncPushResponseSchema,
} from '@khel/core';
import { schema as s } from '@khel/db';
import { UnauthorizedError } from '../../lib/errors';
import { deviceSecret } from '../../lib/device-secret';
import { FeedbackContext } from '../assessment/context';
import { TestLibrary } from '../assessment/library';
import { normRow } from '../assessment/schemas';

const tags = ['sync'];
const security = [{ bearer: [] }];

/** Settings a device needs offline; everything else stays server-side. */
const DEVICE_SETTINGS = [
  'sync.interval_minutes',
  'sync.retry_max_minutes',
  'sync.push_batch_max',
  'auth.app_lock_minutes',
  'auth.pin_max_attempts',
  'training.rpe_anchors',
  'assessment.outlier_typical_errors',
  'assessment.exceptional_percentile',
  'assessment.hand_timing_adjustment_s',
  'assessment.exceptional_values',
  'metrics.bands',
  'goals.schedule_tolerance',
  'alerts.max_snooze_days',
] as const;

/** Reason-code lists screens offer offline (attendance reasons, session types, injuries, voice parsing). */
const DEVICE_REASON_CATEGORIES = [
  'absence_reason',
  'session_type',
  'body_area',
  'injury_type',
  // P13: the phone's case actions (resolve, dismiss, snooze) choose from these.
  'case_outcome',
  'dismiss_reason',
  'snooze_reason',
];

export async function syncRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { sync, db, config, env, audit } = app.services;

  /**
   * A push from a registered mobile device must carry `x-khel-signature: t=<unix>,v1=<hmac>` over the
   * canonical body, keyed by the secret the device received at sign-in. Checked against the body as sent,
   * before validation can add defaults or drop keys.
   */
  async function verifyDeviceSignature(req: FastifyRequest) {
    const user = req.user!;
    if (!user.deviceId) return; // web PWA: no device secret; the bearer token is the credential
    const [device] = await db
      .select({ id: s.devices.id })
      .from(s.devices)
      .where(
        and(eq(s.devices.id, user.deviceId), eq(s.devices.userId, user.userId), isNull(s.devices.revokedAt)),
      );
    if (!device) throw new UnauthorizedError('This device was signed out. Sign in again.');
    const raw = req.headers[SYNC_SIGNATURE_HEADER];
    const sig = parseSignatureHeader(Array.isArray(raw) ? raw[0] : raw);
    if (!sig) throw new UnauthorizedError('Sync requests from the app must be signed');
    const skew = await config.getNumber('sync.signature_max_skew_seconds');
    if (Math.abs(Date.now() / 1000 - sig.t) > skew)
      throw new UnauthorizedError('The phone’s clock is too far from the server’s. Check the date and time.');
    const expected = createHmac('sha256', deviceSecret(env.JWT_SECRET, user.deviceId))
      .update(pushSigningInput(sig.t, req.body))
      .digest();
    if (!timingSafeEqual(expected, Buffer.from(sig.v1, 'hex')))
      throw new UnauthorizedError('The sync request signature does not match');
  }

  r.get('/sync/pull', {
    schema: {
      tags,
      summary: 'Rows changed in your scope since the cursor, with deletions (offline devices)',
      querystring: syncPullQuerySchema,
      response: { 200: syncPullResponseSchema },
      security,
    },
    config: { permission: 'athletes.view' },
    handler: async (req) => sync.pull(req.user!, req.query.cursor, req.query.limit),
  });

  r.post('/sync/push', {
    schema: {
      tags,
      summary: 'Apply writes made offline; each record is accepted, a conflict or rejected',
      body: syncPushRequestSchema,
      response: { 200: syncPushResponseSchema },
      security,
    },
    // Each record checks its own capability; each accepted write is audited by its module.
    config: { permission: 'authenticated', audit: false },
    preValidation: verifyDeviceSignature,
    handler: async (req) => {
      const results = await sync.push(req.user!, req.body.batch, env.DEMO_MODE);
      return { results };
    },
  });

  r.get('/sync/reference', {
    schema: {
      tags,
      summary:
        'Reference pack for offline work: current test versions, batteries, norms, reason codes and device settings',
      response: {
        200: z.object({
          tests: z.array(z.record(z.string(), z.unknown())),
          batteries: z.array(z.record(z.string(), z.unknown())),
          norms: z.array(normRow),
          reasonCodes: z.array(
            z.object({ category: z.string(), code: z.string(), labelEn: z.string(), labelHi: z.string() }),
          ),
          settings: z.record(z.string(), z.unknown()),
          normVersion: z.string().nullable(),
          /** Approved competitions in the device window, for offline result entry (P12). */
          competitions: z.array(
            z.object({
              id: z.uuid(),
              name: z.string(),
              nameHi: z.string().nullable(),
              level: z.string(),
              sportId: z.uuid(),
              ageCategories: z.array(z.string()),
              startOn: z.string(),
              endOn: z.string(),
              venue: z.string().nullable(),
            }),
          ),
          sportEvents: z.array(
            z.object({
              id: z.uuid(),
              sportId: z.uuid(),
              code: z.string(),
              name: z.string(),
              nameHi: z.string(),
              unit: z.string(),
              direction: z.string(),
            }),
          ),
          metrics: z.array(
            z.object({
              code: z.string(),
              nameEn: z.string(),
              nameHi: z.string(),
              icon: z.string(),
              colorToken: z.string(),
              displayOrder: z.number(),
            }),
          ),
        }),
      },
      security,
    },
    config: { permission: 'authenticated' },
    handler: async () => {
      const v = s.testVersions;
      const tests = await db
        .select({
          id: v.id,
          testCode: v.testCode,
          version: v.version,
          nameEn: v.nameEn,
          nameHi: v.nameHi,
          quality: v.quality,
          unit: v.unit,
          direction: v.direction,
          decimals: v.decimals,
          attempts: v.attempts,
          scoringRule: v.scoringRule,
          plausibility: v.plausibility,
          typicalError: v.typicalError,
          minAge: v.minAge,
          maxAge: v.maxAge,
          sportCodes: v.sportCodes,
          methods: v.methods,
          isGrowth: v.isGrowth,
          protocolEn: v.protocolEn,
          protocolHi: v.protocolHi,
          sortOrder: v.sortOrder,
        })
        .from(v)
        .innerJoin(s.tests, and(eq(s.tests.id, v.testId), eq(s.tests.currentVersion, v.version)))
        .where(eq(s.tests.active, true))
        .orderBy(asc(v.sortOrder), asc(v.testCode));
      const settings: Record<string, unknown> = {};
      for (const key of DEVICE_SETTINGS) settings[key] = await config.get(key);
      const rc = s.reasonCodes;
      const reasonCodes = await db
        .select({ category: rc.category, code: rc.code, labelEn: rc.labelEn, labelHi: rc.labelHi })
        .from(rc)
        .where(and(eq(rc.active, true), inArray(rc.category, DEVICE_REASON_CATEGORIES)))
        .orderBy(asc(rc.category), asc(rc.sortOrder));
      const library = new TestLibrary(db, audit);
      const batteries = (await library.batteries()).map((b) => ({
        id: b.id,
        code: b.code,
        nameEn: b.nameEn,
        nameHi: b.nameHi,
        sportId: b.sportId,
        sex: b.sex,
        ageMin: b.ageMin,
        ageMax: b.ageMax,
        priority: b.priority,
        active: b.active,
        tests: b.tests,
      }));
      const norms = await new FeedbackContext(db, config).norms(tests.map((t) => t.testCode));
      const [active] = await db
        .select({ code: s.normVersions.code })
        .from(s.normVersions)
        .where(eq(s.normVersions.isActive, true))
        .limit(1);
      const md = s.metricDefinitions;
      const metrics = await db
        .select({
          code: md.code,
          nameEn: md.nameEn,
          nameHi: md.nameHi,
          icon: md.icon,
          colorToken: md.colorToken,
          displayOrder: md.displayOrder,
        })
        .from(md)
        .where(eq(md.active, true))
        .orderBy(asc(md.displayOrder));
      const window = await config.get<{ past: number; future: number }>('competitions.device_window_days');
      const today = istToday();
      const c = s.competitions;
      const competitions = await db
        .select({
          id: c.id,
          name: c.name,
          nameHi: c.nameHi,
          level: c.level,
          sportId: c.sportId,
          ageCategories: c.ageCategories,
          startOn: c.startOn,
          endOn: c.endOn,
          venue: c.venue,
        })
        .from(c)
        .where(
          and(
            eq(c.status, 'approved'),
            isNull(c.deletedAt),
            gte(c.endOn, isoDate(addDays(today, -window.past))),
            lte(c.startOn, isoDate(addDays(today, window.future))),
          ),
        )
        .orderBy(asc(c.startOn));
      const e = s.sportEvents;
      const sportEvents = await db
        .select({
          id: e.id,
          sportId: e.sportId,
          code: e.code,
          name: e.name,
          nameHi: e.nameHi,
          unit: e.unit,
          direction: e.direction,
        })
        .from(e)
        .orderBy(asc(e.name));
      return {
        tests,
        batteries,
        norms,
        reasonCodes,
        settings,
        normVersion: active?.code ?? null,
        metrics,
        competitions,
        sportEvents,
      };
    },
  });
}
