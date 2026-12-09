import { View, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';

/**
 * The Abhyudaya mark: a sun rising over two running-track lanes (same geometry as the web's
 * `BrandMark`). Lanes take `color`; the sun is always the brand saffron. Decorative unless `label` is set.
 */
export function BrandMark({
  size = 32,
  color,
  label,
  tricolour = false,
}: {
  size?: number;
  color?: string;
  label?: string;
  /** Splits the horizon into saffron, white and green (launch and sign-in only). */
  tricolour?: boolean;
}) {
  const { c } = useTheme();
  const lane = color ?? c.action;
  return (
    <View
      accessible={!!label}
      accessibilityRole={label ? 'image' : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Path d="M8 46a24 24 0 0 1 48 0" fill="none" stroke={lane} strokeWidth={5} strokeLinecap="round" />
        <Path
          d="M18.5 46a13.5 13.5 0 0 1 27 0"
          fill="none"
          stroke={lane}
          strokeWidth={5}
          strokeLinecap="round"
          strokeOpacity={0.55}
        />
        <Circle cx={32} cy={43} r={5.5} fill={c.brandSaffron} />
        {tricolour ? (
          <>
            <Path d="M6 55h17.3" stroke={c.brandSaffron} strokeWidth={5} strokeLinecap="round" />
            <Path d="M23.3 55h17.4" stroke="#ffffff" strokeWidth={5} />
            <Path d="M40.7 55h17.3" stroke={c.brandGreen} strokeWidth={5} strokeLinecap="round" />
          </>
        ) : (
          <Path d="M6 55h52" stroke={lane} strokeWidth={5} strokeLinecap="round" />
        )}
      </Svg>
    </View>
  );
}

/** The signature: 3 dp of saffron, white and green. Identity in a hairline, never a flag. */
export function TricolourRule({ width = 40, style }: { width?: number | `${number}%`; style?: ViewStyle }) {
  const { c } = useTheme();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[{ width, height: 3, flexDirection: 'row', borderRadius: 2, overflow: 'hidden' }, style]}
    >
      <View style={{ flex: 1, backgroundColor: c.brandSaffron }} />
      <View style={{ flex: 1, backgroundColor: '#ffffff' }} />
      <View style={{ flex: 1, backgroundColor: c.brandGreen }} />
    </View>
  );
}
