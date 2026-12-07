import en from '../locales/en.json';
import hi from '../locales/hi.json';

import type { Lang } from './lang';

export type { Lang } from './lang';
export { DEFAULT_LANG } from './lang';
export type Bundle = typeof en;
export const resources = { en: { translation: en }, hi: { translation: hi } } as const;
export const bundles: Record<Lang, Record<string, unknown>> = { en, hi };

/** Flattens nested bundles into dot-separated keys. */
export function flatten(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') Object.assign(out, flatten(v as Record<string, unknown>, key));
    else out[key] = String(v);
  }
  return out;
}

const flat: Record<Lang, Record<string, string>> = { en: flatten(en), hi: flatten(hi) };

export function placeholders(s: string): string[] {
  return [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]!).sort();
}

/**
 * Minimal translator for non-React contexts (API notifications, PDF reports, SMS templates).
 * Supports {{var}} interpolation and `_one`/`_other` plural suffixes with a `count` param.
 */
export function translate(lang: Lang, key: string, params: Record<string, string | number> = {}): string {
  const table = flat[lang] ?? flat.en;
  let template: string | undefined;
  if (typeof params.count === 'number') {
    template = table[`${key}_${params.count === 1 ? 'one' : 'other'}`];
  }
  template ??= table[key] ?? flat.en[key] ?? key;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) =>
    params[name] === undefined ? `{{${name}}}` : String(params[name]),
  );
}

export const t = translate;

/** A reporting period's name: "November 2026" / "नवंबर 2026" for a month key, "Q3 2026" for a quarter key. */
export function periodLabel(lang: Lang, key: string): string {
  const q = /^(\d{4})-Q([1-4])$/.exec(key);
  if (q) return translate(lang, 'dash.quarterLabel', { q: q[2]!, year: q[1]! });
  if (!/^\d{4}-\d{2}$/.test(key)) return key;
  return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${key}-01T00:00:00Z`));
}
