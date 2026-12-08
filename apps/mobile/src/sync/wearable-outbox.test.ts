import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiClient } from '@khel/api-client';
import { uuidv7, type WearableSnapshot } from '@khel/core';
import { nodeSqlite } from '../test/node-sqlite';
import { OfflineStore } from '../offline/store';
import type { DeviceSession } from '../lib/secure';
import { discardTracker, queueTracker, flushTracker } from './wearable-outbox';

const permissions = vi.hoisted(() => vi.fn());
vi.mock('react-native-health-connect', () => ({
  initialize: async () => true,
  getGrantedPermissions: permissions,
}));
// Exercise the queue using Node's AES-GCM implementation in place of the native bridge.
vi.mock('expo-crypto', async () => {
  const { createCipheriv, createDecipheriv, randomBytes } = await import('node:crypto');
  return {
    AESEncryptionKey: { import: async (key: Uint8Array) => key },
    AESSealedData: { fromCombined: (v: string) => Buffer.from(v, 'base64') },
    aesEncryptAsync: async (plain: Uint8Array, key: Uint8Array) => {
      const iv = randomBytes(12),
        cipher = createCipheriv('aes-256-gcm', key, iv),
        bytes = Buffer.concat([cipher.update(plain), cipher.final()]);
      return { combined: async () => Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64') };
    },
    aesDecryptAsync: async (bytes: Buffer, key: Uint8Array) => {
      const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
      cipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
    },
  };
});
const session: DeviceSession = {
  userId: uuidv7(),
  deviceId: uuidv7(),
  role: 'athlete',
  deviceSecret: 'device-test-key',
  name: 'Test',
  nameHi: null,
  capabilities: {},
};
const body: WearableSnapshot = {
  connectionId: uuidv7(),
  capturedAt: '2026-10-04T08:30:00Z',
  from: '2026-10-04',
  through: '2026-10-04',
  readings: [{ metric: 'steps', date: '2026-10-04', value: 321, revision: 1 }],
};
const slot = 'wearable.pending.' + session.userId + '.' + session.deviceId;
let driver: ReturnType<typeof nodeSqlite>, store: OfflineStore;
const posted = vi.fn();
const api = new ApiClient({
  baseUrl: 'http://localhost',
  store: { get: async () => null, set: async () => undefined },
  fetch: async (url, options) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/members')) return Response.json([{ id: session.userId, connected: true }]);
    if (path.endsWith('/timeline'))
      return Response.json({ connectionId: body.connectionId, metrics: ['steps'] });
    return posted(options);
  },
});
beforeEach(async () => {
  driver = nodeSqlite();
  store = new OfflineStore(driver);
  await store.init();
  posted.mockReset();
  permissions.mockResolvedValue([{ recordType: 'Steps', accessType: 'read' }]);
});
afterEach(() => driver.close());
it('retries encrypted data for its owner and preserves a newer concurrent snapshot', async () => {
  await queueTracker(store, session, body);
  const ciphertext = await store.getMeta(slot);
  expect(ciphertext).toBeTruthy();
  expect(ciphertext).not.toContain('steps');
  await flushTracker(store, { ...session, userId: uuidv7() }, api);
  expect(posted).not.toHaveBeenCalled();
  posted.mockRejectedValueOnce(new Error('offline'));
  await expect(flushTracker(store, session, api)).rejects.toThrow();
  expect(await store.getMeta(slot)).toBe(ciphertext);
  posted.mockImplementationOnce(async () => {
    await queueTracker(store, session, { ...body, readings: [] });
    return Response.json({ accepted: 1 });
  });
  await flushTracker(store, session, api);
  expect(await store.getMeta(slot)).toBeTruthy();
  expect(await store.getMeta(slot)).not.toBe(ciphertext);
  posted.mockResolvedValueOnce(Response.json({ accepted: 1 }));
  await flushTracker(store, session, api);
  expect(await store.getMeta(slot)).toBeNull();
});
it('erases the owner’s queued capture even while the API is unreachable', async () => {
  await queueTracker(store, session, body);
  await discardTracker(store, { ...session, userId: uuidv7() });
  expect(await store.getMeta(slot)).toBeTruthy();
  await discardTracker(store, session);
  expect(await store.getMeta(slot)).toBeNull();
  expect(posted).not.toHaveBeenCalled();
});
it('discards readings when platform permission has been withdrawn', async () => {
  await queueTracker(store, session, body);
  permissions.mockResolvedValueOnce([]);
  await flushTracker(store, session, api);
  expect(posted).not.toHaveBeenCalled();
  expect(await store.getMeta(slot)).toBeNull();
});
