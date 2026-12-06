/**
 * Deterministic JSON: object keys sorted recursively, so equal values always serialise (and hash, and
 * sign) identically on the server and on devices. Used by the audit chain and by signed sync pushes.
 */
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

/** The exact string a device signs for a sync push (ADR-0002): `<unix seconds>.<canonical body>`. */
export const pushSigningInput = (timestamp: number, body: unknown): string =>
  `${timestamp}.${canonicalJson(body)}`;

/** Header carrying the push signature: `t=<unix seconds>,v1=<hex HMAC-SHA256>`. */
export const SYNC_SIGNATURE_HEADER = 'x-khel-signature';

export function parseSignatureHeader(h: string | undefined): { t: number; v1: string } | null {
  if (!h) return null;
  const parts = Object.fromEntries(h.split(',').map((p) => p.trim().split('=') as [string, string]));
  const t = Number(parts.t);
  return Number.isInteger(t) && /^[0-9a-f]{64}$/.test(parts.v1 ?? '') ? { t, v1: parts.v1! } : null;
}
