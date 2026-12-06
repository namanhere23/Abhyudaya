/** Display helpers: dates DD-MM-YYYY in IST and Indian digit grouping (AGENTS.md §3). */
import { formatDateIST, formatDateTimeIST, formatIndianNumber } from '@khel/core';

export const fmtDate = (v: string | Date | null | undefined): string => (v ? formatDateIST(v) : '—');
export const fmtDateTime = (v: string | Date | null | undefined): string => (v ? formatDateTimeIST(v) : '—');
export const fmtNumber = (v: number | null | undefined, decimals = 0): string =>
  v === null || v === undefined || Number.isNaN(v) ? '—' : formatIndianNumber(v, decimals);

export function relativeTime(v: string | Date, lang: 'en' | 'hi', now = Date.now()): string {
  const t = typeof v === 'string' ? new Date(v).getTime() : v.getTime();
  const diff = Math.round((t - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(diff, 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86_400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86_400), 'day');
}
