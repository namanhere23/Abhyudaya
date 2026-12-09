import type { ReactNode } from 'react';
import { Text, type TextStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../theme/ThemeProvider';
import { type } from '../../theme/tokens';
import {
  fontFor,
  HEADLINE_MAX_SCALE,
  LINE_HEIGHT,
  MAX_FONT_SCALE,
  qa,
  qaHeadline,
  roleStyle,
  weightOf,
  type Role,
  type Script,
} from '../../theme/typography';

export type TextTone = 'ink' | 'muted' | 'subtle' | 'danger' | 'action' | 'inverse' | 'insight';

/** The script the UI is in: decides the font family and line height for every piece of text. */
export function useScript(): Script {
  const { i18n } = useTranslation();
  return i18n.language === 'hi' ? 'hi' : 'en';
}

export function useToneColor(tone: TextTone): string {
  const { c } = useTheme();
  return {
    ink: c.ink,
    muted: c.inkMuted,
    subtle: c.inkSubtle,
    danger: c.danger,
    action: c.action,
    inverse: c.inkInverse,
    insight: c.insight,
  }[tone];
}

/**
 * All app text. Either a `variant` (a text role: display, title, heading, body, label, caption) or the
 * older `size` + `weight` pair; both pick the right Noto face for the script and grow with font scale.
 */
export function T({
  children,
  variant,
  size = 'md',
  weight,
  tone = 'ink',
  style,
  numberOfLines,
  role,
  center,
  selectable,
}: {
  children: ReactNode;
  variant?: Role;
  size?: keyof typeof type;
  weight?: TextStyle['fontWeight'];
  tone?: TextTone;
  style?: TextStyle | (TextStyle | false | undefined)[];
  numberOfLines?: number;
  role?: 'header';
  center?: boolean;
  selectable?: boolean;
}) {
  const script = useScript();
  const color = useToneColor(tone);
  const raw: TextStyle = variant
    ? roleStyle(variant, script)
    : {
        ...fontFor(script, weightOf(weight ?? '400')),
        fontSize: type[size],
        lineHeight: Math.round(type[size] * LINE_HEIGHT[script]),
      };
  const headline = variant === 'display' || variant === 'title';
  const scale = headline ? qaHeadline : qa;
  const base: TextStyle = {
    ...raw,
    ...(variant && weight ? fontFor(script, weightOf(weight)) : null),
    fontSize: scale(raw.fontSize as number),
    lineHeight: scale(raw.lineHeight as number),
  };
  return (
    <Text
      accessibilityRole={role}
      numberOfLines={numberOfLines}
      maxFontSizeMultiplier={headline ? HEADLINE_MAX_SCALE : MAX_FONT_SCALE}
      selectable={selectable}
      style={[base, { color }, center && { textAlign: 'center' }, style as TextStyle]}
    >
      {children}
    </Text>
  );
}

/** Scores and key counts: the "scoreboard" numerals, heavy with tabular figures. */
export function Score({
  children,
  size = 'xxl',
  tone = 'ink',
}: {
  children: ReactNode;
  size?: keyof typeof type;
  tone?: TextTone;
}) {
  const color = useToneColor(tone);
  return (
    <Text
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      style={{
        ...fontFor('en', '800'),
        color,
        fontSize: qa(type[size]),
        lineHeight: qa(Math.round(type[size] * 1.15)),
        fontVariant: ['tabular-nums', 'lining-nums'],
        letterSpacing: -0.5,
      }}
    >
      {children}
    </Text>
  );
}
