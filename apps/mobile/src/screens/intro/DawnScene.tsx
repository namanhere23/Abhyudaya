import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeProvider';
import { haptic } from '../../lib/haptics';

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

export const LANES = 8;
export const RAYS = 24;
/** Moonlit lane colour (12.6:1 on Raat), as on the web landing page. */
const MOON = '#c9d4f2';

/** Geometry of the scene for a given box: the sun rises over semicircular lanes from the horizon. */
export function dawnGeometry(width: number, height: number) {
  const s = Math.min(width, height * 1.35, 560);
  const cx = width / 2;
  const horizon = height * 0.86;
  const r0 = s * 0.16;
  const gap = s * 0.045;
  const sun = s * 0.058;
  /** Where the sun sits once risen (progress 0) and at the top of its climb (progress = steps). */
  const sunLow = horizon - sun * 1.6;
  const sunHigh = Math.max(sun * 2.2, horizon - (r0 + gap * (LANES - 1)) - sun * 2.4);
  return { s, cx, horizon, r0, gap, sun, sunLow, sunHigh };
}

function Lane({
  i,
  cx,
  horizon,
  r,
  play,
  animate,
}: {
  i: number;
  cx: number;
  horizon: number;
  r: number;
  play: SharedValue<number>;
  animate: boolean;
}) {
  const length = Math.PI * r;
  const d = `M ${cx - r} ${horizon} A ${r} ${r} 0 0 1 ${cx + r} ${horizon}`;
  // Inner lanes draw first; each takes 700 ms, 90 ms after the one inside it.
  const props = useAnimatedProps(() => {
    const t = animate ? Math.min(1, Math.max(0, (play.value - i * 90) / 700)) : 1;
    const eased = 1 - Math.pow(1 - t, 3);
    return { strokeDashoffset: length * (1 - eased) };
  });
  return (
    <APath
      d={d}
      fill="none"
      stroke={MOON}
      strokeOpacity={0.6 - i * 0.055}
      strokeWidth={i === 0 ? 2.5 : 1.5}
      strokeDasharray={[length, length]}
      strokeLinecap="round"
      animatedProps={props}
    />
  );
}

/** Two runners, saffron and green, lapping their lanes: athletes in motion, never stopping. */
function Runner({
  cx,
  horizon,
  r,
  color,
  period,
}: {
  cx: number;
  horizon: number;
  r: number;
  color: string;
  period: number;
}) {
  const length = Math.PI * r;
  const dash = Math.max(10, length * 0.08);
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(
      1400,
      withRepeat(withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
  }, [t, period]);
  const props = useAnimatedProps(() => ({
    strokeDashoffset: interpolate(t.value, [0, 1], [dash, -length + dash]),
    strokeOpacity: Math.min(1, t.value * 6),
  }));
  return (
    <APath
      d={`M ${cx - r} ${horizon} A ${r} ${r} 0 0 1 ${cx + r} ${horizon}`}
      fill="none"
      stroke={color}
      strokeWidth={3}
      strokeLinecap="round"
      strokeDasharray={[dash, length + dash]}
      animatedProps={props}
    />
  );
}

/**
 * "Pehli kiran" (first light). Plays once on mount (lanes draw, the sun rises, rays and the tricolour
 * horizon appear), then the sun's height follows `progress` (0..steps) as onboarding moves on. With
 * `animate` off (reduced motion, low-end phones, screen readers) it renders the finished frame.
 */
export function DawnScene({
  width,
  height,
  progress,
  steps,
  animate,
  onPlayed,
  label,
}: {
  width: number;
  height: number;
  progress: SharedValue<number>;
  steps: number;
  animate: boolean;
  onPlayed?: () => void;
  label: string;
}) {
  const { c } = useTheme();
  const g = useMemo(() => dawnGeometry(width, height), [width, height]);
  const play = useSharedValue(animate ? 0 : 4000);

  useEffect(() => {
    if (!animate) {
      onPlayed?.();
      return;
    }
    play.value = withTiming(4000, { duration: 4000, easing: Easing.linear }, (done) => {
      if (done && onPlayed) runOnJS(onPlayed)();
    });
    // The sun clears the horizon at about 1.8 s: one firm pulse, the only haptic in the sequence.
    const id = setTimeout(() => haptic.milestone(), 1800);
    return () => clearTimeout(id);
  }, [animate, onPlayed, play]);

  /** 0 → 1 as the sun rises out of the horizon (900–1800 ms). */
  const sunUp = (p: number) => {
    'worklet';
    const t = Math.min(1, Math.max(0, (p - 900) / 900));
    return 1 - Math.pow(1 - t, 3);
  };

  const sunY = (p: number, prog: number) => {
    'worklet';
    const risen = g.horizon + g.sun * 1.2 + (g.sunLow - g.horizon - g.sun * 1.2) * sunUp(p);
    const climb = steps > 0 ? Math.min(1, Math.max(0, prog / steps)) : 0;
    return risen + (g.sunHigh - g.sunLow) * climb;
  };

  const sunProps = useAnimatedProps(() => ({ cy: sunY(play.value, progress.value) }));
  const glowProps = useAnimatedProps(() => ({
    cy: sunY(play.value, progress.value),
    opacity: 0.15 + 0.5 * sunUp(play.value) + 0.2 * Math.min(1, progress.value / Math.max(1, steps)),
  }));
  const raysBox = g.sun * 8;
  const raysStyle = useAnimatedStyle(() => {
    const t = Math.min(1, Math.max(0, (play.value - 1500) / 600));
    return {
      opacity: t * (0.45 + 0.55 * Math.min(1, progress.value / Math.max(1, steps))),
      transform: [
        { translateX: g.cx - raysBox / 2 },
        { translateY: sunY(play.value, progress.value) - raysBox / 2 },
      ],
    };
  });
  const horizonProps = useAnimatedProps(() => {
    const t = Math.min(1, Math.max(0, (play.value - 1500) / 500));
    return { strokeDashoffset: (1 - t) * width };
  });
  // Lanes drift a little against the swipe: parallax at about a twentieth of the page movement.
  const lanesStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -progress.value * width * 0.04 }],
  }));

  const rays = useMemo(
    () =>
      Array.from({ length: RAYS }, (_, k) => {
        const a = (k / RAYS) * Math.PI * 2;
        const r1 = g.sun * 1.9;
        const r2 = g.sun * (k % 2 ? 2.9 : 3.5);
        return { x1: Math.cos(a) * r1, y1: Math.sin(a) * r1, x2: Math.cos(a) * r2, y2: Math.sin(a) * r2 };
      }),
    [g.sun],
  );
  const third = width / 3;

  const layer = { position: 'absolute', left: 0, top: 0, width, height } as const;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width, height }}>
      <Svg width={width} height={height} style={layer}>
        <Defs>
          <RadialGradient id="dawn-glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={c.brandGlow} stopOpacity={0.55} />
            <Stop offset="100%" stopColor={c.brandGlow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <ACircle cx={g.cx} r={g.sun * 6} fill="url(#dawn-glow)" animatedProps={glowProps} />
      </Svg>
      <Animated.View style={[layer, lanesStyle]}>
        <Svg width={width} height={height}>
          {Array.from({ length: LANES }, (_, i) => (
            <Lane
              key={i}
              i={i}
              cx={g.cx}
              horizon={g.horizon}
              r={g.r0 + g.gap * i}
              play={play}
              animate={animate}
            />
          ))}
          {animate ? (
            <>
              <Runner
                cx={g.cx}
                horizon={g.horizon}
                r={g.r0 + g.gap * 2}
                color={c.brandSaffron}
                period={5200}
              />
              <Runner cx={g.cx} horizon={g.horizon} r={g.r0 + g.gap * 5} color={c.brandGreen} period={6800} />
            </>
          ) : null}
        </Svg>
      </Animated.View>
      <Animated.View
        style={[{ position: 'absolute', left: 0, top: 0, width: raysBox, height: raysBox }, raysStyle]}
      >
        <Svg width={raysBox} height={raysBox}>
          <G x={raysBox / 2} y={raysBox / 2}>
            {rays.map((r, k) => (
              <Line
                key={k}
                x1={r.x1}
                y1={r.y1}
                x2={r.x2}
                y2={r.y2}
                stroke={c.brandGlow}
                strokeWidth={2}
                strokeLinecap="round"
              />
            ))}
          </G>
        </Svg>
      </Animated.View>
      <Svg width={width} height={height} style={layer}>
        <ACircle cx={g.cx} r={g.sun} fill={c.brandSaffron} animatedProps={sunProps} />
        {/* Ground: hides the sun until it rises, and carries the tricolour horizon. */}
        <Path d={`M0 ${g.horizon + 1.5} H${width} V${height} H0 Z`} fill={c.rail} />
        <APath
          d={`M0 ${g.horizon} H${width}`}
          stroke={MOON}
          strokeOpacity={0.35}
          strokeWidth={1}
          strokeDasharray={[width, width]}
          animatedProps={horizonProps}
        />
        <APath
          d={`M0 ${g.horizon} H${third}`}
          stroke={c.brandSaffron}
          strokeWidth={3}
          strokeDasharray={[width, width]}
          animatedProps={horizonProps}
        />
        <APath
          d={`M${third * 2} ${g.horizon} H${width}`}
          stroke={c.brandGreen}
          strokeWidth={3}
          strokeDasharray={[width, width]}
          animatedProps={horizonProps}
        />
      </Svg>
    </View>
  );
}
