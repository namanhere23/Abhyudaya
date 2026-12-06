import { createHmac } from 'node:crypto';

/**
 * Per-device key for signing sync pushes (ADR-0002). Derived from the server key and the device id, so
 * nothing secret is stored; revoking the device (`devices.revoked_at`) ends it, and each sign-in registers
 * a new device with a new key.
 */
export const deviceSecret = (serverKey: string, deviceId: string): string =>
  createHmac('sha256', serverKey).update(`khel-device-sync\u0000${deviceId}`).digest('hex');
