import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronRight,
  CircleCheck,
  CircleDashed,
  Eye,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, space, TOUCH, type } from '../../theme/tokens';
import { Icon } from './button';
import { Score, T } from './text';

/** Content never stretches past this on tablets; it centres instead, like a native reading column. */
export const CONTENT_MAX = 720;

export function useGutter() {
  const { width } = useWindowDimensions();
  return width >= 600 ? space.xl : space.lg;
}

/** Page frame: chalk background, gutters that widen on tablets, a centred reading column. */
export function Screen({
  children,
  scroll = true,
  padded = true,
  header,
  footer,
  topInset,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  header?: ReactNode;
  /** Pinned to the bottom, in the thumb zone: the screen's one primary action. */
  footer?: ReactNode;
  /** For screens without a navigation header: keep content clear of the status bar. */
  topInset?: boolean;
}) {
  const { c } = useTheme();
  const gutter = useGutter();
  const column: ViewStyle = { width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center' };
  const body: ViewStyle | undefined = padded
    ? { paddingHorizontal: gutter, paddingTop: space.lg, paddingBottom: space.xxxl, gap: space.xl }
    : undefined;
  return (
    <SafeAreaView
      edges={topInset ? ['top', 'left', 'right'] : ['left', 'right']}
      style={{ flex: 1, backgroundColor: c.page }}
    >
      {header}
      {scroll ? (
        <ScrollView contentContainerStyle={[body, column]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, body, column]}>{children}</View>
      )}
      {footer ? (
        <View
          style={{
            paddingHorizontal: gutter,
            paddingTop: space.md,
            paddingBottom: space.md,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: c.line,
            backgroundColor: c.page,
          }}
        >
          <View style={column}>{footer}</View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/**
 * A surface. `plain` (default) is a hairline-bordered white panel; `hero` is the one filled block a
 * screen may have; `flush` drops the padding so rows run edge to edge.
 */
export function Card({
  children,
  style,
  variant = 'plain',
  flush,
}: {
  children: ReactNode;
  style?: ViewStyle;
  variant?: 'plain' | 'hero';
  flush?: boolean;
}) {
  const { c } = useTheme();
  return (
    <View
      style={[
        {
          borderRadius: radius.card,
          borderWidth: variant === 'hero' ? 0 : StyleSheet.hairlineWidth * 2,
          borderColor: c.line,
          backgroundColor: variant === 'hero' ? c.actionSoft : c.surface,
          padding: flush ? 0 : space.lg,
          gap: space.md,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Section heading: sentence case at 18 dp, with an optional trailing action. Never all caps. */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: space.sm,
        flexWrap: 'wrap',
      }}
    >
      <T size="lg" weight="700" role="header" style={{ flexShrink: 1 }}>
        {children}
      </T>
      {action}
    </View>
  );
}

/**
 * A titled group of rows on one surface: the "lane". Rows are separated by hairlines, so a screen of
 * sections reads as one calm column instead of a stack of identical cards.
 */
export function Section({
  title,
  action,
  children,
  footer,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { c } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  return (
    <View style={{ gap: space.sm }}>
      {title ? <SectionTitle action={action}>{title}</SectionTitle> : null}
      <View
        style={{
          borderRadius: radius.card,
          borderWidth: StyleSheet.hairlineWidth * 2,
          borderColor: c.line,
          backgroundColor: c.surface,
          overflow: 'hidden',
        }}
      >
        {rows.map((row, i) => (
          <View
            key={row.key ?? i}
            style={i ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line } : undefined}
          >
            {row.type === Row
              ? cloneElement(row as ReactElement<{ divider?: boolean }>, { divider: false })
              : row}
          </View>
        ))}
      </View>
      {footer}
    </View>
  );
}

/**
 * A list row: optional leading icon, title that wraps, metadata, and a trailing value. Tappable rows
 * get a chevron and a pressed tint; static rows stay plain.
 */
export function Row({
  title,
  subtitle,
  right,
  onPress,
  accessibilityLabel,
  icon,
  iconTone,
  inset = true,
  divider = true,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  icon?: LucideIcon;
  iconTone?: string;
  /** Horizontal padding (off when the row sits inside a padded card). */
  inset?: boolean;
  /** Hairline under the row. A `Section` turns it off for its rows and draws its own separators. */
  divider?: boolean;
}) {
  const { c } = useTheme();
  const content = (
    <>
      {icon ? (
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: radius.input + 2,
            backgroundColor: c.surfaceSunken,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon icon={icon} size={18} color={iconTone ?? c.action} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        {typeof title === 'string' ? <T weight="600">{title}</T> : title}
        {typeof subtitle === 'string' ? (
          <T size="sm" tone="muted">
            {subtitle}
          </T>
        ) : (
          subtitle
        )}
      </View>
      {right}
      {onPress ? <Icon icon={ChevronRight} size={18} color={c.inkSubtle} /> : null}
    </>
  );
  const base: ViewStyle = {
    minHeight: TOUCH + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: inset ? space.lg : 0,
    borderBottomWidth: divider ? StyleSheet.hairlineWidth : 0,
    borderBottomColor: c.line,
  };
  if (!onPress) return <View style={base}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, { backgroundColor: pressed ? c.actionSoft : 'transparent' }]}
    >
      {content}
    </Pressable>
  );
}

export type Tone = 'good' | 'watch' | 'serious' | 'critical' | 'none' | 'action';

/** Status always carries an icon as well as colour, so it reads in greyscale and to colour-blind users. */
const STATUS_ICON: Partial<Record<Tone, LucideIcon>> = {
  good: CircleCheck,
  watch: Eye,
  serious: TriangleAlert,
  critical: OctagonAlert,
  none: CircleDashed,
};

export function Badge({ label, tone = 'none', icon = true }: { label: string; tone?: Tone; icon?: boolean }) {
  const { c } = useTheme();
  const map: Record<Tone, [string, string]> = {
    good: [c.statusGood, c.statusGoodSoft],
    watch: [c.statusWatch, c.statusWatchSoft],
    serious: [c.statusSerious, c.statusSeriousSoft],
    critical: [c.danger, c.dangerSoft],
    none: [c.statusNone, c.statusNoneSoft],
    action: [c.action, c.actionSoft],
  };
  const [fg, bg] = map[tone];
  const glyph = icon ? STATUS_ICON[tone] : undefined;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: space.sm + 2,
        paddingVertical: 3,
      }}
    >
      {glyph ? <Icon icon={glyph} size={13} color={fg} /> : null}
      <T size="xs" weight="600" style={{ color: fg }}>
        {label}
      </T>
    </View>
  );
}

/** A number with its label and, where there is one, its comparison: never a bare number. */
export function StatTile({
  label,
  value,
  unit,
  context,
  style,
}: {
  label: string;
  value: string;
  unit?: string;
  context?: ReactNode;
  style?: ViewStyle;
}) {
  const { c } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ''}`}
      style={[
        {
          flexGrow: 1,
          flexBasis: 140,
          gap: space.xs,
          padding: space.lg,
          borderRadius: radius.card,
          borderWidth: StyleSheet.hairlineWidth * 2,
          borderColor: c.line,
          backgroundColor: c.surface,
        },
        style,
      ]}
    >
      <T size="sm" tone="muted">
        {label}
      </T>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' }}>
        <Score size="xxl">{value}</Score>
        {unit ? (
          <T size="sm" tone="muted" style={{ fontSize: type.sm }}>
            {unit}
          </T>
        ) : null}
      </View>
      {context}
    </View>
  );
}
