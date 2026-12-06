import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Shared with devices so signed sync pushes and the audit chain serialise identically. */
export { canonicalJson } from '@khel/core';

export const sha256Hex = (s: string): string => createHash('sha256').update(s).digest('hex');

/** Keyed hash for short secrets (OTPs, PINs) so a database leak does not reveal them. */
export const secretHash = (secret: string, ...parts: string[]): string =>
  createHash('sha256')
    .update([secret, ...parts].join('\u0000'))
    .digest('hex');

export const safeEqualHex = (a: string, b: string): boolean => {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
};

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url');

export const randomDigits = (n: number): string => Array.from({ length: n }, () => randomInt(0, 10)).join('');
