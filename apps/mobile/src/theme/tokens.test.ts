import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dark, light, outdoor, type Palette } from './tokens';

const css = readFileSync(fileURLToPath(new URL('../../../web/src/styles/tokens.css', import.meta.url)), 'utf8');

/** Resolves the web's semantic variables for one theme block (following var(--ab-*) references). */
function webTheme(selector: string | null): Record<string, string> {
  const block = (sel: string) => {
    const i = css.indexOf(sel);
    return css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i));
  };
  const vars = (b: string) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
  const root = vars(block(':root'));
  const merged = { ...root, ...(selector ? vars(block(selector)) : {}) };
  const resolve = (v: string): string => {
    const m = /^var\(--([\w-]+)\)$/.exec(v);
    return m ? resolve(merged[m[1]!] ?? root[m[1]!]!) : v.toLowerCase();
  };
  return Object.fromEntries(Object.entries(merged).map(([k, v]) => [k, resolve(v)]));
}

const cssName = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function compare(p: Palette, selector: string | null) {
  const web = webTheme(selector);
  for (const [k, v] of Object.entries(p)) expect([k, web[cssName(k)]]).toEqual([k, v]);
}

describe('mobile theme matches the web tokens', () => {
  it('light', () => compare(light, null));
  it('dark', () => compare(dark, "[data-theme='dark']"));
  it('outdoor', () => compare(outdoor, "[data-theme='outdoor']"));
});
