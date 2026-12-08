import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { LucideIcon } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { motion, radius, space, TOUCH, type } from '../../theme/tokens';
import { fontFor, MAX_FONT_SCALE, qa } from '../../theme/typography';
import { useMotionLevel } from '../../theme/motion';
import { useScript } from './text';

/** Lucide icon at the app's sizes (20 inline, 24 in navigation). Always decorative: the label says it. */
export function Icon({ icon: I, size = 20, color }: { icon: LucideIcon; size?: number; color?: string }) {
  const { c } = useTheme();
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <I size={size} color={color ?? c.ink} strokeWidth={size >= 24 ? 1.75 : 2} />
    </View>
  );
}

/** Press feedback on the UI thread: a 3% scale-down, or nothing under reduced motion. */
export function usePressScale() {
  const level = useMotionLevel();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return {
    style,
    onPressIn: () => {
      if (level === 'full') scale.value = withTiming(0.97, { duration: motion.press });
    },
    onPressOut: () => {
      scale.value = withTiming(1, { duration: motion.press });
    },
  };
}

/** `light` and `sun` are for the Raat (night) canvas only: first launch and sign-in. */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'light' | 'sun';

/** One action, named for what happens ("Save session", never "Submit"). One primary per screen. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  accessibilityHint,
  style,
  compact,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  /** A Lucide icon, or any element (kept for older call sites). */
  icon?: LucideIcon | ReactNode;
  accessibilityHint?: string;
  style?: ViewStyle;
  /** Shorter (40 dp visual, 48 dp hit area) for secondary actions inside rows and cards. */
  compact?: boolean;
}) {
  const { c } = useTheme();
  const script = useScript();
  const press = usePressScale();
  const bg = {
    primary: c.action,
    secondary: c.surface,
    ghost: 'transparent',
    danger: c.danger,
    light: '#ffffff',
    sun: c.brandSaffron,
  }[variant];
  const fg = {
    primary: c.actionInk,
    secondary: c.action,
    ghost: c.action,
    danger: c.inkInverse,
    light: c.rail,
    sun: c.rail,
  }[variant];
  const off = disabled || loading;
  const iconEl =
    typeof icon === 'function' || (typeof icon === 'object' && icon !== null && 'render' in icon) ? (
      <Icon icon={icon as LucideIcon} size={18} color={fg} />
    ) : (
      (icon as ReactNode)
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      hitSlop={compact ? 4 : undefined}
      style={[
        { borderRadius: radius.card },
        style?.alignSelf ? { alignSelf: style.alignSelf } : null,
        style?.flex !== undefined ? { flex: style.flex } : null,
      ]}
    >
      {({ pressed }) => (
        <Animated.View
          style={[
            {
              minHeight: compact ? 40 : TOUCH,
              borderRadius: radius.card,
              borderWidth: variant === 'secondary' ? 1 : 0,
              borderColor: c.lineStrong,
              paddingHorizontal: compact ? space.md : space.lg,
              paddingVertical: space.sm,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: space.sm,
              backgroundColor: pressed && variant === 'ghost' ? c.actionSoft : bg,
              opacity: off ? 0.5 : pressed && variant !== 'ghost' ? 0.92 : 1,
            },
            press.style,
            style,
          ]}
        >
          {loading ? <ActivityIndicator color={fg} /> : iconEl}
          <Text
            maxFontSizeMultiplier={MAX_FONT_SCALE}
            style={{
              ...fontFor(script, '600'),
              color: fg,
              fontSize: qa(compact ? type.sm : type.md),
              textAlign: 'center',
              flexShrink: 1,
            }}
          >
            {label}
          </Text>
        </Animated.View>
      )}
    </Pressable>
  );
}

/** Icon-only button: the label is required and read aloud. */
export function IconButton({
  icon,
  label,
  onPress,
  color,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: string;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: TOUCH,
        height: TOUCH,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? c.actionSoft : 'transparent',
      })}
    >
      <Icon icon={icon} size={22} color={color ?? c.ink} />
    </Pressable>
  );
}
