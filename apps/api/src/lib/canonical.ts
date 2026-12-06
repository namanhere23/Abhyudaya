import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** Deterministic JSON: object keys sorted recursively, so equal values always hash equally. */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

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
