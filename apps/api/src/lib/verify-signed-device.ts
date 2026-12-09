import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { parseSignatureHeader, pushSigningInput, SYNC_SIGNATURE_HEADER } from '@khel/core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { deviceSecret } from './device-secret';
import { UnauthorizedError } from './errors';
export async function verifySignedDevice(
  { db, config, env }: FastifyInstance['services'],
  req: FastifyRequest,
) {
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
