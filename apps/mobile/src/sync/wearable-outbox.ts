import { ApiError, type ApiClient } from '@khel/api-client';
import { SYNC_SIGNATURE_HEADER, wearableSnapshot, type WearableSnapshot } from '@khel/core';
import { AESEncryptionKey, AESSealedData, aesEncryptAsync, aesDecryptAsync } from 'expo-crypto';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';
import type { OfflineStore } from '../offline/store';
import type { DeviceSession } from '../lib/secure';
import { signPush } from './signing';

function owner(session: DeviceSession) {
  if (!session.deviceId || !session.deviceSecret || session.role !== 'athlete')
    throw Error('A personal device session is required');
  const slot = 'wearable.pending.' + session.userId + '.' + session.deviceId;
  const key = () =>
    AESEncryptionKey.import(hmac(sha256, utf8ToBytes(session.deviceSecret!), utf8ToBytes(slot)));
  return { slot, key };
}

/** The last complete snapshot covers corrections across the same window. A concurrent upload only acknowledges its own ciphertext. */
export async function queueTracker(store: OfflineStore, session: DeviceSession, body: WearableSnapshot) {
  const { slot, key } = owner(session);
  const sealed = await aesEncryptAsync(
    utf8ToBytes(JSON.stringify(wearableSnapshot.parse(body))),
    await key(),
  );
  await store.setMeta(slot, String(await sealed.combined('base64')));
}

/** Forget local readings immediately when their owner disconnects this device. */
export async function discardTracker(store: OfflineStore, session: DeviceSession) {
  await store.setMeta(owner(session).slot, null);
}

export async function flushTracker(store: OfflineStore, session: DeviceSession, client: ApiClient) {
  if (session.role !== 'athlete' || !session.deviceSecret || !session.deviceId) return;
  const { slot, key } = owner(session),
    cipher = await store.getMeta(slot);
  if (!cipher) return;
  const plain = await aesDecryptAsync(AESSealedData.fromCombined(cipher), await key());
  const body = wearableSnapshot.parse(JSON.parse(new TextDecoder().decode(plain)));
  const hc = await import('react-native-health-connect');
  if (!(await hc.initialize())) return;
  const permissions = await hc.getGrantedPermissions();
  const types = new Set(permissions.filter((p) => p.accessType === 'read').map((p) => p.recordType));
  // Snapshots also reconcile deletions. Every granted series must still be readable at delivery.
  const report = await client.wearables.members();
  if (!report.some((m) => m.connected)) {
    await store.clearMetaIfEqual(slot, cipher);
    return;
  }
  const member = report.find((m) => m.connected)!;
  try {
    const grant = await client.wearables.timeline(member.id, body.through);
    const metricTypes = {
      steps: 'Steps',
      restingHr: 'RestingHeartRate',
      sleepMinutes: 'SleepSession',
    } as const;
    if (
      grant.connectionId !== body.connectionId ||
      grant.metrics.some((m) => !(m in metricTypes) || !types.has(metricTypes[m as keyof typeof metricTypes]))
    ) {
      await store.clearMetaIfEqual(slot, cipher);
      return;
    }
    const result = await client.post<{ accepted: number }>('/wearables/native/snapshot', body, {
      headers: { [SYNC_SIGNATURE_HEADER]: signPush(session.deviceSecret, body) },
    });
    await store.clearMetaIfEqual(slot, cipher);
    return result;
  } catch (error) {
    if (error instanceof ApiError && [400, 403, 404, 409, 422].includes(error.status))
      await store.clearMetaIfEqual(slot, cipher);
    throw error;
  }
}
