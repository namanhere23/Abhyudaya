import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** scrypt password hash `scrypt$<N>$<saltHex>$<hashHex>` (shared by the seed and the API). */
export function hashPassword(password: string, salt = randomBytes(16).toString('hex'), N = 16384): string {
  const hash = scryptSync(password, salt, 32, { N }).toString('hex');
  return `scrypt$${N}$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, n, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !n || !salt || !hash) return false;
  const candidate = scryptSync(password, salt, 32, { N: Number(n) });
  const expected = Buffer.from(hash, 'hex');
  return expected.length === candidate.length && timingSafeEqual(expected, candidate);
}

export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');
