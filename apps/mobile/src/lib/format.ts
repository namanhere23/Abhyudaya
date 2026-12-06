import type { Lang } from '@khel/i18n';
import { ageInYears } from '@khel/core';

const locale = (lang: Lang) => (lang === 'hi' ? 'hi-IN' : 'en-IN');

/** DD-MM-YYYY in India time (AGENTS.md §3). */
export function fmtDate(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso) : iso;
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' })
    .format(d)
    .replace(/\//g, '-');
  return p;
}

export function fmtTime(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(locale(lang), { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).format(
    new Date(iso),
  );
}

/** Today's date in India time as YYYY-MM-DD (what a session date means to a coach). */
export function todayIst(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

export const fmtNumber = (n: number, lang: Lang, digits = 0) =>
  new Intl.NumberFormat(locale(lang), { maximumFractionDigits: digits }).format(n);

export const ageOn = (dob: string, on: string) => ageInYears(dob, on);

/** The name to show in the current language, falling back to English. */
export const displayName = (r: { nameEn?: unknown; nameHi?: unknown; name?: unknown }, lang: Lang): string =>
  String((lang === 'hi' && r.nameHi) || r.nameEn || r.name || '');
