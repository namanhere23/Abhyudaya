import { useEffect } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { useMotionLevel } from '../theme/motion';
import { motion, radius, space } from '../theme/tokens';
import { haptic } from '../lib/haptics';
import { Score, T } from './ui';

/** Sun with twelve short rays: the personal-best mark. */
function Sun({ size }: { size: number }) {
  const { c } = useTheme();
  const rays = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2);
  return (
    <Svg width={size} height={size} viewBox="-20 -20 40 40">
      {rays.map((a) => (
        <Line
          key={a}
          x1={Math.cos(a) * 11}
          y1={Math.sin(a) * 11}
          x2={Math.cos(a) * 17}
          y2={Math.sin(a) * 17}
          stroke={c.brandGlow}
          strokeWidth={2}
          strokeLinecap="round"
        />
      ))}
      <Circle r={8} fill={c.brandSaffron} />
    </Svg>
  );
}

/**
 * A short, earned celebration for a real milestone (a personal best): a night-blue card drops in at the
 * top, the sun rises behind the new number with one firm haptic, and it leaves on its own after about
 * two and a half seconds. Screen readers hear the same sentence. Never for routine saves.
 */
export function Celebration({
  title,
  value,
  detail,
  onDone,
}: {
  title: string;
  value: string;
  detail: string;
  onDone: () => void;
}) {
  const { c } = useTheme();
  const level = useMotionLevel();
  const { top } = useSafeAreaInsets();
  const show = useSharedValue(0);
  const sun = useSharedValue(level === 'full' ? 0 : 1);

  useEffect(() => {
    haptic.milestone();
    AccessibilityInfo.announceForAccessibility(`${title}. ${value}. ${detail}`);
    const hold = 2400;
    const finish = () => onDone();
    if (level === 'full') {
      show.value = withSequence(
        withTiming(1, { duration: motion.screen, easing: Easing.out(Easing.cubic) }),
        withDelay(
          hold,
          withTiming(0, { duration: motion.state }, (done) => done && runOnJS(finish)()),
        ),
      );
      sun.value = withDelay(
        120,
        withTiming(1, { duration: motion.celebrate, easing: Easing.out(Easing.back(1.4)) }),
      );
    } else {
      show.value = withSequence(
        withTiming(1, { duration: motion.state }),
        withDelay(
          hold,
          withTiming(0, { duration: motion.state }, (done) => done && runOnJS(finish)()),
        ),
      );
    }
  }, [detail, level, onDone, show, sun, title, value]);

  const card = useAnimatedStyle(() => ({
    opacity: show.value,
    transform: [{ translateY: level === 'full' ? (1 - show.value) * -24 : 0 }],
  }));
  const sunStyle = useAnimatedStyle(() => ({
    opacity: sun.value,
    transform: [{ translateY: (1 - sun.value) * 18 }, { scale: 0.7 + 0.3 * sun.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { position: 'absolute', left: space.lg, right: space.lg, top: top + space.md, zIndex: 20 },
        card,
      ]}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          padding: space.lg,
          borderRadius: radius.sheet,
          backgroundColor: c.rail,
          shadowColor: '#000',
          shadowOpacity: 0.25,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 8 },
          elevation: 8,
        }}
      >
        <Animated.View style={sunStyle}>
          <Sun size={52} />
        </Animated.View>
        <View style={{ flex: 1, gap: 2 }}>
          <T size="sm" weight="700" style={{ color: c.brandGlow }}>
            {title}
          </T>
          <Score size="xl" tone="inverse">
            {value}
          </Score>
          <T size="sm" style={{ color: c.railInk }}>
            {detail}
          </T>
        </View>
      </View>
    </Animated.View>
  );
}
