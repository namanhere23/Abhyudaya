import type { TextStyle } from 'react-native';
import { type } from './tokens';

/**
 * Type system (APP_REDESIGN.md §2.3): Noto Sans for English, Noto Sans Devanagari for Hindi, the same
 * families as the web. Devanagari carries its own Latin, so a Hindi screen never switches font mid-line.
 * Android ignores `fontWeight` for custom fonts, so the weight is chosen through the family name.
 */
export type Weight = '400' | '600' | '700' | '800';
export type Script = 'en' | 'hi';

export const FONT_FAMILY: Record<Script, Record<Weight, string>> = {
  en: {
    '400': 'NotoSans_400Regular',
    '600': 'NotoSans_600SemiBold',
    '700': 'NotoSans_700Bold',
    '800': 'NotoSans_800ExtraBold',
  },
  hi: {
    '400': 'NotoSansDevanagari_400Regular',
    '600': 'NotoSansDevanagari_600SemiBold',
    '700': 'NotoSansDevanagari_700Bold',
    '800': 'NotoSansDevanagari_800ExtraBold',
  },
};

/** Maps any `fontWeight` a screen asks for onto the four loaded weights. */
export function weightOf(w: TextStyle['fontWeight'] | undefined): Weight {
  const n = typeof w === 'number' ? w : w === 'bold' ? 700 : Number(w ?? 400) || 400;
  if (n >= 800) return '800';
  if (n >= 700) return '700';
  if (n >= 500) return '600';
  return '400';
}

/** Matras and conjuncts need about 25% more leading than Latin, or they clip at large font scales. */
export const LINE_HEIGHT: Record<Script, number> = { en: 1.45, hi: 1.75 };

export function fontFor(script: Script, weight: Weight): Pick<TextStyle, 'fontFamily' | 'fontWeight'> {
  // fontWeight stays as a hint for the system fallback before fonts load (and on web).
  return { fontFamily: FONT_FAMILY[script][weight], fontWeight: weight };
}

/** Text roles. Size, weight and tracking; line height comes from the script. */
export const ROLE = {
  display: { size: type.display, weight: '800', tracking: -1.2 },
  title: { size: type.xxl, weight: '800', tracking: -0.6 },
  heading: { size: type.xl, weight: '700', tracking: -0.3 },
  body: { size: type.md, weight: '400', tracking: 0 },
  label: { size: type.sm, weight: '600', tracking: 0 },
  caption: { size: type.xs, weight: '400', tracking: 0.1 },
} as const satisfies Record<string, { size: number; weight: Weight; tracking: number }>;
export type Role = keyof typeof ROLE;

export function roleStyle(role: Role, script: Script): TextStyle {
  const r = ROLE[role];
  return {
    ...fontFor(script, r.weight),
    fontSize: r.size,
    // Large Devanagari headlines need less extra leading than running text, which needs room for matras.
    lineHeight: Math.round(r.size * (script === 'hi' && r.size >= 28 ? 1.45 : LINE_HEIGHT[script])),
    // Tight tracking suits Latin display type; Devanagari's shirorekha must not be squeezed.
    letterSpacing: script === 'hi' ? 0 : r.tracking,
  };
}

/** Text never grows past 200% (WCAG 1.4.4); layouts are built and checked to hold at that scale. */
export const MAX_FONT_SCALE = 2;

/**
 * QA only: a web build cannot receive the phone's font-size setting, so `EXPO_PUBLIC_QA_FONT_SCALE=2`
 * multiplies text sizes to preview 200% (APP_REDESIGN.md phase 6). Unset in real builds, where the OS
 * font scale applies through `allowFontScaling` as usual.
 */
export const QA_FONT_SCALE = (() => {
  const v = Number(process.env.EXPO_PUBLIC_QA_FONT_SCALE);
  return Number.isFinite(v) && v > 0 ? Math.min(v, MAX_FONT_SCALE) : 1;
})();
export const qa = (n: number) => Math.round(n * QA_FONT_SCALE);

/**
 * Headlines are already large, so they grow less (as iOS does for large titles): 1.3× at most, which
 * keeps a 36 dp headline from breaking words on a 360 dp screen while body text still reaches 200%.
 */
export const HEADLINE_MAX_SCALE = 1.3;
export const qaHeadline = (n: number) => Math.round(n * Math.min(QA_FONT_SCALE, HEADLINE_MAX_SCALE));
