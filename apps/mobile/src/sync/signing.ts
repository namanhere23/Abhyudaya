import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { pushSigningInput } from '@khel/core';

/**
 * The `x-khel-signature` value for a push body (ADR-0002): HMAC-SHA256 with the device key over
 * `<unix seconds>.<canonical JSON>`. Pure JavaScript, so it runs the same in Hermes and in tests.
 */
export function signPush(deviceSecret: string, body: unknown, nowMs: number = Date.now()): string {
  const t = Math.floor(nowMs / 1000);
  const mac = hmac(sha256, utf8ToBytes(deviceSecret), utf8ToBytes(pushSigningInput(t, body)));
  return `t=${t},v1=${bytesToHex(mac)}`;
}
