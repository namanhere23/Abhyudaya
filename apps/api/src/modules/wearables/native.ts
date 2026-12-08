import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { isoDate, addDays, istToday, wearableSourcesConfig, wearableSnapshot } from '@khel/core';
import { schema as s } from '@khel/db';
import { ConflictError, ForbiddenError, ValidationError } from '../../lib/errors';
import { verifySignedDevice } from '../../lib/verify-signed-device';
import { subjectFilter } from './access';
import { retentionCutoff } from './retention';
import { reconcileDays } from './reconcile';
export async function nativeRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<ZodTypeProvider>(),
    { db, env } = app.services;
  api.post('/wearables/native/snapshot', {
    config: {
      permission: 'wearables.self',
      idempotency: false,
      audit: { object: 'wearable_snapshot', sensitive: true },
    },
    schema: { body: wearableSnapshot },
    preValidation: (req) => verifySignedDevice(app.services, req),
    handler: async (req) => {
      const user = req.user!,
        body = req.body;
      if (!user.deviceId || user.role !== 'athlete' || env.DEMO_MODE) throw new ForbiddenError();
      if (!wearableSourcesConfig.parse(await app.services.config.get('wearables.sources')).healthConnect)
        throw new ForbiddenError();
      const filter = await subjectFilter(app.services, user, 'wearables.self'),
        { athletes: a, wearableConnections: c } = s;
      if (
        body.from > body.through ||
        body.through > istToday() ||
        body.from < isoDate(addDays(new Date(body.through), -29)) ||
        Date.parse(body.capturedAt) > Date.now() + 60000 ||
        body.readings.some((x) => x.date < body.from || x.date > body.through) ||
        new Set(body.readings.map((p) => p.metric + p.date)).size !== body.readings.length
      )
        throw new ValidationError('Invalid snapshot window');
      const cutoff = await retentionCutoff(app.services.config);
      if (body.through < cutoff) throw new ValidationError('Reading is outside the retention window');
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ conn: c, birth: a.dateOfBirth })
          .from(c)
          .innerJoin(a, eq(a.id, c.athleteId))
          .where(and(filter, eq(c.id, body.connectionId), eq(c.nativeDeviceId, user.deviceId!)))
          .for('update');
        if (!row || row.conn.source !== 'healthConnect') throw new ForbiddenError();
        if (row.conn.nativeSnapshot && row.conn.nativeSnapshot.getTime() >= Date.parse(body.capturedAt))
          throw new ConflictError('Refresh the device snapshot');
        const from = [cutoff, body.from, row.birth.replace(/^\d{4}/, (y) => String(Number(y) + 18))]
          .sort()
          .at(-1)!;
        await tx
          .update(c)
          .set({ nativeSnapshot: new Date(body.capturedAt) })
          .where(eq(c.id, row.conn.id));
        return reconcileDays(
          tx,
          row.conn,
          body.readings.filter((x) => x.date >= from),
          from,
          body.through,
        );
      });
    },
  });
}
