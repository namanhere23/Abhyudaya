import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeProvider';
import { useMotionLevel } from '../../theme/motion';
import { radius, space } from '../../theme/tokens';
import { haptic } from '../../lib/haptics';
import { T } from './text';

/**
 * The app's one chart style (APP_REDESIGN.md §2.6): a 10 dp lane with the value as a filled run and an
 * optional tick for the norm or target. The label states the insight; tapping shows the exact value,
 * which screen readers hear as the accessible value. One hue plus a tick and a number, so it never
 * depends on colour alone.
 */
export function LaneBar({
  share,
  label,
  valueText,
  detail,
  tick,
  tone,
}: {
  /** 0..1 */
  share: number;
  /** The insight, above the lane ("62nd percentile in age group"). */
  label: string;
  /** The exact value, shown on the right ("62"). */
  valueText?: string;
  /** Shown on tap: comparison or exact figures ("Norm band 40–70 · last test 58"). */
  detail?: string;
  /** 0..1 position of a reference mark (norm, target). */
  tick?: number;
  tone?: string;
}) {
  const { c } = useTheme();
  const level = useMotionLevel();
  const [open, setOpen] = useState(false);
  const [trackW, setTrackW] = useState(0);
  const clamped = Math.max(0, Math.min(1, Number.isFinite(share) ? share : 0));
  const w = useSharedValue(level === 'full' ? 0 : clamped);
  useEffect(() => {
    w.value =
      level === 'full' ? withTiming(clamped, { duration: 420, easing: Easing.out(Easing.cubic) }) : clamped;
  }, [clamped, level, w]);
  // Pixel width from the measured track: percentage widths animate unreliably on some renderers.
  const fill = useAnimatedStyle(() => ({ width: w.value * trackW }));
  const pct = Math.round(clamped * 100);
  const content = (
    <View style={{ gap: space.xs + 2 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          justifyContent: 'space-between',
          gap: space.sm,
        }}
      >
        <T size="sm" weight="600" style={{ flexShrink: 1 }}>
          {label}
        </T>
        {valueText ? (
          <T size="sm" weight="700" style={{ fontVariant: ['tabular-nums'] }}>
            {valueText}
          </T>
        ) : null}
      </View>
      <View
        onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
        style={{
          height: 10,
          borderRadius: radius.pill,
          backgroundColor: c.surfaceSunken,
          overflow: 'hidden',
        }}
      >
        <Animated.View
          style={[{ height: 10, borderRadius: radius.pill, backgroundColor: tone ?? c.action }, fill]}
        />
        {tick !== undefined ? (
          <View
            style={{
              position: 'absolute',
              left: `${Math.max(0, Math.min(1, tick)) * 100}%`,
              top: -2,
              bottom: -2,
              width: 2,
              marginLeft: -1,
              backgroundColor: c.ink,
            }}
          />
        ) : null}
      </View>
      {open && detail ? (
        <T size="sm" tone="muted">
          {detail}
        </T>
      ) : null}
    </View>
  );
  const a11y = {
    accessibilityRole: 'progressbar' as const,
    accessibilityLabel: label,
    accessibilityValue: {
      min: 0,
      max: 100,
      now: pct,
      text: [valueText, detail].filter(Boolean).join(', ') || undefined,
    },
  };
  if (!detail) return <View {...a11y}>{content}</View>;
  return (
    <Pressable
      {...a11y}
      accessibilityHint={undefined}
      onPress={() => {
        haptic.select();
        setOpen((o) => !o);
      }}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, paddingVertical: space.xs })}
    >
      {content}
    </Pressable>
  );
}
