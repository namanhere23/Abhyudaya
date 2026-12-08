import { useEffect, type ReactNode } from 'react';
import { View, type DimensionValue, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { CloudOff, Inbox, RotateCw, TriangleAlert, type LucideIcon } from 'lucide-react-native';
import { NetworkError } from '@khel/api-client';
import { useTheme } from '../../theme/ThemeProvider';
import { useMotionLevel } from '../../theme/motion';
import { radius, space } from '../../theme/tokens';
import { Button, Icon } from './button';
import { T } from './text';

/** Icon on two hairline lane arcs: the running-track motif, quietly, for blank and error states. */
function StateIcon({ icon, tone }: { icon: LucideIcon; tone?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ width: 88, height: 88, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: 44,
          borderWidth: 1,
          borderColor: c.line,
          opacity: 0.6,
        }}
      />
      <View
        style={{ position: 'absolute', inset: 14, borderRadius: 30, borderWidth: 1, borderColor: c.line }}
      />
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 14,
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: c.line,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon icon={icon} size={20} color={tone ?? c.inkMuted} />
      </View>
    </View>
  );
}

/** Empty: why it is empty, and the next action. `children` is the explanation. */
export function EmptyState({
  children,
  action,
  title,
  icon = Inbox,
}: {
  children?: ReactNode;
  action?: ReactNode;
  title?: string;
  icon?: LucideIcon;
}) {
  return (
    <View
      style={{ paddingVertical: space.xxl, paddingHorizontal: space.lg, alignItems: 'center', gap: space.sm }}
    >
      <StateIcon icon={icon} />
      {title ? (
        <T weight="700" center style={{ marginTop: space.sm }}>
          {title}
        </T>
      ) : null}
      {children ? (
        <T tone="muted" center style={{ maxWidth: 420, marginTop: title ? 0 : space.sm }}>
          {children}
        </T>
      ) : null}
      {action ? (
        <View style={{ marginTop: space.md, alignSelf: 'stretch', alignItems: 'center' }}>{action}</View>
      ) : null}
    </View>
  );
}

/**
 * Error: what went wrong in plain words, and a retry. A network failure says so and that saved work is
 * safe; anything else shows the server's message.
 */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const offline = error instanceof NetworkError;
  const message = offline
    ? t('errors.cantReach')
    : error instanceof Error && error.message
      ? error.message
      : t('common.somethingWentWrong');
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ paddingVertical: space.xl, alignItems: 'center', gap: space.sm }}
    >
      <StateIcon icon={offline ? CloudOff : TriangleAlert} tone={offline ? c.inkMuted : c.danger} />
      <T center style={{ maxWidth: 420, marginTop: space.sm }}>
        {message}
      </T>
      {onRetry ? (
        <Button variant="secondary" compact icon={RotateCw} label={t('common.retry')} onPress={onRetry} />
      ) : null}
    </View>
  );
}

/** A placeholder block that matches the shape it stands in for. Pulses gently; still under reduced motion. */
export function Skeleton({
  width = '100%',
  height = 16,
  rounded = radius.input,
  style,
}: {
  width?: DimensionValue;
  height?: number;
  rounded?: number;
  style?: ViewStyle;
}) {
  const { c } = useTheme();
  const level = useMotionLevel();
  const o = useSharedValue(1);
  useEffect(() => {
    if (level !== 'full') return;
    o.value = withRepeat(withTiming(0.45, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(o);
  }, [level, o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: rounded, backgroundColor: c.surfaceSunken }, anim, style]}
    />
  );
}

/** Skeleton for a list: rows the height of real rows, so nothing jumps when data arrives. */
export function SkeletonRows({ count = 4 }: { count?: number }) {
  const { t } = useTranslation();
  return (
    <View
      accessible
      accessibilityLabel={t('common.loading')}
      style={{ gap: space.lg, paddingVertical: space.md }}
    >
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Skeleton width={36} height={36} rounded={10} />
          <View style={{ flex: 1, gap: space.sm }}>
            <Skeleton width={i % 2 ? '55%' : '70%'} height={14} />
            <Skeleton width={i % 2 ? '35%' : '45%'} height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}
