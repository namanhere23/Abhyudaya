import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

/** A salted hash of the app PIN, kept in the phone's secure keystore. The PIN itself is never stored. */
export interface PinRecord {
  salt: string;
  hash: string;
  iterations: number;
}

/** PBKDF2 rounds: enough to slow guessing from a stolen keystore dump, quick enough on a budget phone. */
const ITERATIONS = 20_000;

export const PIN_PATTERN = /^\d{4,6}$/;

export function hashPin(pin: string, salt: Uint8Array, iterations = ITERATIONS): PinRecord {
  if (!PIN_PATTERN.test(pin)) throw new Error('A PIN is 4 to 6 digits');
  const hash = pbkdf2(sha256, utf8ToBytes(pin), salt, { c: iterations, dkLen: 32 });
  return { salt: bytesToHex(salt), hash: bytesToHex(hash), iterations };
}

export function checkPin(pin: string, rec: PinRecord): boolean {
  if (!PIN_PATTERN.test(pin)) return false;
  const actual = pbkdf2(sha256, utf8ToBytes(pin), hexToBytes(rec.salt), { c: rec.iterations, dkLen: 32 });
  const expected = hexToBytes(rec.hash);
  let diff = actual.length ^ expected.length;
  for (let i = 0; i < Math.min(actual.length, expected.length); i++) diff |= actual[i]! ^ expected[i]!;
  return diff === 0;
}

export type UnlockResult = { ok: true } | { ok: false; remaining: number; lockedOut: boolean };

/** One unlock attempt against the stored record and the running failure count. */
export function attemptUnlock(pin: string, rec: PinRecord, failures: number, maxAttempts: number) {
  if (checkPin(pin, rec)) return { result: { ok: true } as UnlockResult, failures: 0 };
  const next = failures + 1;
  const remaining = Math.max(0, maxAttempts - next);
  return { result: { ok: false, remaining, lockedOut: remaining === 0 } as UnlockResult, failures: next };
}

/** The app locks again after this long in the background (`auth.app_lock_minutes`). */
export const shouldLock = (backgroundedAt: number | null, now: number, lockMinutes: number): boolean =>
  backgroundedAt !== null && now - backgroundedAt >= lockMinutes * 60_000;
