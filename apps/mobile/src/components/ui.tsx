import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space, TOUCH, type } from '../theme/tokens';

export function Screen({
  children,
  scroll = true,
  padded = true,
  header,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  header?: ReactNode;
}) {
  const { c } = useTheme();
  const body = padded ? { padding: space.lg, gap: space.lg } : undefined;
  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: c.page }}>
      {header}
      {scroll ? (
        <ScrollView contentContainerStyle={body} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, body]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

type TextTone = 'ink' | 'muted' | 'subtle' | 'danger' | 'action' | 'inverse';

export function T({
  children,
  size = 'md',
  weight = '400',
  tone = 'ink',
  style,
  numberOfLines,
  role,
}: {
  children: ReactNode;
  size?: keyof typeof type;
  weight?: TextStyle['fontWeight'];
  tone?: TextTone;
  style?: TextStyle;
  numberOfLines?: number;
  role?: 'header';
}) {
  const { c } = useTheme();
  const color = {
    ink: c.ink,
    muted: c.inkMuted,
    subtle: c.inkSubtle,
    danger: c.danger,
    action: c.action,
    inverse: c.inkInverse,
  }[tone];
  return (
    <Text
      accessibilityRole={role}
      numberOfLines={numberOfLines}
      style={[{ color, fontSize: type[size], fontWeight: weight, lineHeight: type[size] * 1.45 }, style]}
    >
      {children}
    </Text>
  );
}

/** Measurements and key counts: heavy, tabular figures (the "scoreboard" numerals of Abhyudaya UI). */
export function Score({ children, size = 'xxl' }: { children: ReactNode; size?: keyof typeof type }) {
  const { c } = useTheme();
  return (
    <Text style={{ color: c.ink, fontSize: type[size], fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.5 }}>
      {children}
    </Text>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  accessibilityHint,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  accessibilityHint?: string;
  style?: ViewStyle;
}) {
  const { c } = useTheme();
  const bg = { primary: c.action, secondary: c.surface, ghost: 'transparent', danger: c.danger }[variant];
  const fg = { primary: c.actionInk, secondary: c.action, ghost: c.action, danger: c.inkInverse }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          borderColor: variant === 'secondary' ? c.lineStrong : 'transparent',
          opacity: off ? 0.55 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon}
      <Text style={{ color: fg, fontSize: type.md, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  hint,
  error,
  ...input
}: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <T size="sm" weight="600">
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={c.inkSubtle}
        {...input}
        style={[
          styles.input,
          { borderColor: error ? c.danger : c.lineStrong, color: c.ink, backgroundColor: c.surface },
        ]}
      />
      {error ? (
        <T size="sm" tone="danger">
          {error}
        </T>
      ) : hint ? (
        <T size="sm" tone="muted">
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const { c } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }, style]}>{children}</View>
  );
}

export function Row({
  title,
  subtitle,
  right,
  onPress,
  accessibilityLabel,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const { c } = useTheme();
  const content = (
    <>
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
    </>
  );
  if (!onPress) return <View style={[styles.row, { borderColor: c.line }]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderColor: c.line, backgroundColor: pressed ? c.actionSoft : 'transparent' }]}
    >
      {content}
    </Pressable>
  );
}

export type Tone = 'good' | 'watch' | 'serious' | 'critical' | 'none' | 'action';

export function Badge({ label, tone = 'none' }: { label: string; tone?: Tone }) {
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
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 }}>
      <Text style={{ color: fg, fontSize: type.xs, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

/** A selectable pill (attendance status, RPE). Selected state is shown by fill and announced. */
export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  tone = 'action',
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  tone?: 'action' | 'danger' | 'good';
}) {
  const { c } = useTheme();
  const strong = { action: c.action, danger: c.danger, good: c.statusGood }[tone];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      hitSlop={4}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? strong : c.surface,
          borderColor: selected ? strong : c.lineStrong,
        },
      ]}
    >
      <Text style={{ color: selected ? c.inkInverse : c.ink, fontSize: type.sm, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function SwitchRow({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const { c } = useTheme();
  return (
    <View style={[styles.row, { borderColor: c.line }]}>
      <View style={{ flex: 1 }}>
        <T weight="600">{label}</T>
        {hint ? (
          <T size="sm" tone="muted">
            {hint}
          </T>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: c.action, false: c.lineStrong }}
      />
    </View>
  );
}

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View style={{ paddingVertical: space.xxl, alignItems: 'center', gap: space.md }}>
      <T tone="muted" style={{ textAlign: 'center' }}>
        {children}
      </T>
      {action}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <T size="sm" weight="700" tone="muted" role="header">
      {children}
    </T>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH,
    borderRadius: radius.card,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  input: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: space.md,
    fontSize: type.md,
  },
  card: { borderWidth: 1, borderRadius: radius.card, padding: space.lg, gap: space.md },
  row: {
    minHeight: TOUCH + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chip: {
    minHeight: 40,
    minWidth: 44,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
