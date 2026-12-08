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
    lineHeight: Math.round(r.size * LINE_HEIGHT[script]),
    // Tight tracking suits Latin display type; Devanagari's shirorekha must not be squeezed.
    letterSpacing: script === 'hi' ? 0 : r.tracking,
  };
}

/** Text never grows past 200% (WCAG 1.4.4); layouts are built and checked to hold at that scale. */
export const MAX_FONT_SCALE = 2;
