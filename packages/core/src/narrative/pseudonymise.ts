/**
 * Pseudonymisation for AI drafting (FR-NAR-04, DPDP): names, permanent IDs, phone numbers and email
 * addresses are replaced with tokens before any text leaves the server, and put back in the reply.
 * Tokens carry no digits, so they never interfere with the grounding check.
 */

export interface KnownIdentifier {
  /** What the value is, used in its token: ATHLETE, COACH, INSTITUTION, DISTRICT, GUARDIAN … */
  kind: string;
  value: string | null | undefined;
}

/** Permanent IDs (UPA-26-000123-7, UPC-…, UPI-…), Indian mobile numbers and email addresses. */
const PATTERNS: { kind: string; re: RegExp }[] = [
  { kind: 'ID', re: /\bUP[ACI](?:-\d{2})?-\d{4,6}-\d\b/gi },
  { kind: 'EMAIL', re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  { kind: 'PHONE', re: /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g },
];

const SUFFIXES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const suffix = (n: number): string =>
  n < 26 ? SUFFIXES[n]! : suffix(Math.floor(n / 26) - 1) + SUFFIXES[n % 26]!;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Token shape: `[ATHLETE]`, `[COACH_B]`, `[PHONE]` … */
export const TOKEN_RE = /\[[A-Z]+(?:_[A-Z]+)?\]/g;

export interface Pseudonymiser {
  /** Replaces every known identifier and every ID, phone or email pattern with its token. */
  hide(text: string): string;
  /** `hide` applied to every string inside a value (facts objects, arrays). */
  hideDeep<T>(value: T): T;
  /** Puts the original values back in place of the tokens. */
  restore(text: string): string;
  /** token → original value. */
  readonly tokens: ReadonlyMap<string, string>;
}

export function pseudonymiser(known: readonly KnownIdentifier[]): Pseudonymiser {
  const tokens = new Map<string, string>();
  const byValue = new Map<string, string>();
  const perKind = new Map<string, number>();
  const tokenFor = (kind: string, value: string): string => {
    const key = value.toLowerCase();
    const existing = byValue.get(key);
    if (existing) return existing;
    const n = perKind.get(kind) ?? 0;
    perKind.set(kind, n + 1);
    const token = n === 0 ? `[${kind}]` : `[${kind}_${suffix(n)}]`;
    tokens.set(token, value);
    byValue.set(key, token);
    return token;
  };
  // Tokens are numbered in the order given; replacement (in `hide`) goes longest first.
  const names = known
    .filter((k): k is { kind: string; value: string } => Boolean(k.value?.trim()))
    .map((k) => ({ kind: k.kind.toUpperCase().replace(/[^A-Z]/g, ''), value: k.value.trim() }));
  for (const n of names) tokenFor(n.kind, n.value);
  // Given names alone ("Asha") are hidden too, as the same token as the full name.
  for (const n of names) {
    const first = n.value.split(/\s+/)[0]!;
    if (first.length >= 3 && first !== n.value && !byValue.has(first.toLowerCase()))
      byValue.set(first.toLowerCase(), byValue.get(n.value.toLowerCase())!);
  }

  const hide = (text: string): string => {
    // Patterns first, so an email address is hidden whole before a name inside it is.
    let out = text;
    for (const p of PATTERNS) out = out.replace(p.re, (m) => tokenFor(p.kind, m));
    const values = [...byValue.keys()].sort((a, b) => b.length - a.length);
    for (const v of values) {
      // Word boundaries for Latin text; Devanagari has no \b, so match it as is.
      const latin = /^[\w\s.'-]+$/.test(v);
      const re = new RegExp(latin ? `\\b${escape(v)}\\b` : escape(v), 'gi');
      out = out.replace(re, byValue.get(v)!);
    }
    return out;
  };

  const hideDeep = <T>(value: T): T => {
    if (typeof value === 'string') return hide(value) as T;
    if (Array.isArray(value)) return value.map((v) => hideDeep(v)) as T;
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, hideDeep(v)])) as T;
    return value;
  };

  const restore = (text: string): string => text.replace(TOKEN_RE, (t) => tokens.get(t) ?? t);

  return { hide, hideDeep, restore, tokens };
}
