import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeProvider';
import { useMotionLevel } from '../theme/motion';
import { radius, space } from '../theme/tokens';
import { kv } from '../lib/kv';
import { haptic } from '../lib/haptics';
import { T } from './ui';

const ARRIVED_KEY = 'kp.firstArrival';

/** Lanes and sun at the band's right edge; the sun is its own layer so it can rise. */
function Horizon({ size, sunStyle }: { size: number; sunStyle: object }) {
  const { c } = useTheme();
  const lanes = [0.34, 0.46, 0.58, 0.7];
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ width: size, height: size * 0.62 }}
    >
      <Svg width={size} height={size * 0.62} viewBox="0 0 100 62">
        {lanes.map((r, i) => (
          <Path
            key={r}
            d={`M ${50 - r * 70} 62 A ${r * 70} ${r * 70} 0 0 1 ${50 + r * 70} 62`}
            fill="none"
            stroke="#c9d4f2"
            strokeOpacity={0.5 - i * 0.1}
            strokeWidth={1.4}
          />
        ))}
      </Svg>
      <Animated.View
        style={[
          { position: 'absolute', left: size / 2 - size * 0.09, top: size * 0.62 - size * 0.2 },
          sunStyle,
        ]}
      >
        <Svg width={size * 0.18} height={size * 0.18} viewBox="0 0 20 20">
          <Circle cx={10} cy={10} r={9} fill={c.brandSaffron} />
        </Svg>
      </Animated.View>
    </View>
  );
}

/**
 * Today's hero on the Raat canvas: greeting, date and a one-line summary beside a small sunrise. On the
 * very first arrival after sign-in the sun rises into place (the end of the first-launch story); every
 * later visit shows it already risen.
 */
export function DawnBand({
  title,
  eyebrow,
  children,
}: {
  title: string;
  eyebrow?: string;
  children?: ReactNode;
}) {
  const { c } = useTheme();
  const level = useMotionLevel();
  const [first, setFirst] = useState<boolean | null>(null);
  const rise = useSharedValue(1);

  useEffect(() => {
    let alive = true;
    kv.get(ARRIVED_KEY)
      .then((v) => {
        if (!alive) return;
        setFirst(v !== '1');
        if (v !== '1') void kv.set(ARRIVED_KEY, '1').catch(() => undefined);
      })
      .catch(() => alive && setFirst(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!first || level !== 'full') return;
    rise.value = 0;
    rise.value = withDelay(250, withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }));
    const id = setTimeout(() => haptic.select(), 1100);
    return () => clearTimeout(id);
  }, [first, level, rise]);

  const sunStyle = useAnimatedStyle(() => ({
    opacity: 0.2 + 0.8 * rise.value,
    transform: [{ translateY: (1 - rise.value) * 26 }],
  }));

  return (
    <View
      style={{
        backgroundColor: c.rail,
        borderRadius: radius.card + 4,
        // In dark mode Raat sits almost on the page colour: a hairline keeps the band's edge.
        borderWidth: 1,
        borderColor: c.line,
        padding: space.lg,
        paddingBottom: space.lg,
        overflow: 'hidden',
        gap: space.md,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: space.md,
        }}
      >
        {eyebrow ? (
          <T size="sm" weight="600" style={{ color: c.railInk, paddingBottom: space.xs }}>
            {eyebrow}
          </T>
        ) : (
          <View />
        )}
        <Horizon size={84} sunStyle={sunStyle} />
      </View>
      <T variant="title" role="header" style={{ color: '#ffffff', marginTop: -space.xs }}>
        {title}
      </T>
      {/* Horizon rule: the tricolour, as on the first launch. */}
      <View
        style={{ flexDirection: 'row', height: 2, marginHorizontal: -space.lg }}
        importantForAccessibility="no-hide-descendants"
      >
        <View style={{ flex: 1, backgroundColor: c.brandSaffron }} />
        <View style={{ flex: 1, backgroundColor: 'rgba(201,212,242,0.35)' }} />
        <View style={{ flex: 1, backgroundColor: c.brandGreen }} />
      </View>
      {children}
    </View>
  );
}
