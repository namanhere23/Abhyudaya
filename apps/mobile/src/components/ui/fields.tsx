import { useState } from 'react';
import { Pressable, Switch, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Search } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { radius, space, TOUCH, type } from '../../theme/tokens';
import { fontFor, MAX_FONT_SCALE, qa } from '../../theme/typography';
import { haptic } from '../../lib/haptics';
import { Icon } from './button';
import { T, useScript } from './text';

function useInputStyle(focused: boolean, error?: boolean) {
  const { c } = useTheme();
  const script = useScript();
  return {
    minHeight: TOUCH,
    borderWidth: focused || error ? 2 : 1,
    // Keep the text still when the border thickens on focus.
    paddingHorizontal: focused || error ? space.md - 1 : space.md,
    borderRadius: radius.input,
    borderColor: error ? c.danger : focused ? c.action : c.lineInput,
    backgroundColor: c.surface,
    color: c.ink,
    ...fontFor(script, '400'),
    fontSize: qa(type.md),
  } as const;
}

/** Label above, hint or error below. Errors say what is wrong and how to fix it. */
export function Field({
  label,
  hint,
  error,
  ...input
}: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  const style = useInputStyle(focused, !!error);
  return (
    <View style={{ gap: space.xs + 2 }}>
      <T size="sm" weight="600">
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholderTextColor={c.inkSubtle}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        {...input}
        onFocus={(e) => {
          setFocused(true);
          input.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          input.onBlur?.(e);
        }}
        style={[style, input.style]}
      />
      {error ? (
        <T size="sm" tone="danger" role={undefined}>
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

/** Search box with a leading icon; the placeholder doubles as the accessible name. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
}) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  const style = useInputStyle(focused);
  return (
    <View style={{ justifyContent: 'center' }}>
      <View style={{ position: 'absolute', left: space.md, zIndex: 1 }} pointerEvents="none">
        <Icon icon={Search} size={18} color={c.inkSubtle} />
      </View>
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={c.inkSubtle}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        returnKeyType="search"
        style={[style, { paddingLeft: space.md + 26 }]}
      />
    </View>
  );
}

/** A selectable pill (attendance status, RPE, language). 48 dp tall; the choice is announced. */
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
  const script = useScript();
  const strong = { action: c.action, danger: c.danger, good: c.statusGood }[tone];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={() => {
        if (!selected) haptic.select();
        onPress();
      }}
      style={({ pressed }) => ({
        minHeight: TOUCH,
        minWidth: TOUCH,
        paddingHorizontal: space.lg,
        borderRadius: radius.pill,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: selected ? strong : pressed ? c.actionSoft : c.surface,
        borderColor: selected ? strong : c.lineStrong,
      })}
    >
      <Text
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={{ ...fontFor(script, '600'), color: selected ? c.inkInverse : c.ink, fontSize: qa(type.sm) }}
      >
        {label}
      </Text>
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
    <View
      style={{
        minHeight: TOUCH + 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.sm,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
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
        onValueChange={(v) => {
          haptic.select();
          onChange(v);
        }}
        trackColor={{ true: c.action, false: c.lineInput }}
        thumbColor={c.surface}
      />
    </View>
  );
}
