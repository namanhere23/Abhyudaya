import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../theme/ThemeProvider';
import { space, TOUCH, type } from '../theme/tokens';
import mark from '../../assets/khel-mark.png';
import { CalendarDate } from './CalendarDate';

export const MAX_PIN_LENGTH = 6;
export type PinStage = 'create' | 'confirm' | 'unlock';

const KEY_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['', '0', 'delete'],
] as const;
type PinKey = Exclude<(typeof KEY_ROWS)[number][number], ''>;

interface PinEntryProps {
  stage: PinStage;
  name?: string;
  length: number;
  canSubmit: boolean;
  busy: boolean;
  error: string | null;
  onKey: (key: PinKey) => void;
  onSubmit: () => void;
  onRecover: () => void;
}

export function PinEntry({ stage, name, length, canSubmit, busy, error, onKey, onSubmit, onRecover }: PinEntryProps) {
  const { t, i18n } = useTranslation();
  const { c, scheme } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const disabled = !canSubmit || busy;
  const hint = stage === 'unlock' && !name ? t('mobile.pin.unlockOffline') : t(`mobile.pin.${stage}Hint`, { name });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: c.page }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.frame}>
          <View style={[styles.brand, { borderBottomColor: c.line }]}>
            <Image source={mark} accessible={false} style={styles.mark} />
            <Text style={[styles.wordmark, { color: c.ink }]}>{t('app.name')}</Text>
            <View style={{ flex: 1, alignItems: 'flex-end' }}><CalendarDate /></View>
          </View>

          <View style={styles.intro}>
            {stage !== 'unlock' && (
              <View style={styles.step}>
                <View style={styles.track} aria-hidden>
                  <View style={[styles.segment, { backgroundColor: c.action }]} />
                  <View style={[styles.segment, { backgroundColor: stage === 'confirm' ? c.action : c.lineStrong }]} />
                </View>
                <Text style={[styles.stepLabel, { color: c.inkMuted }]}>
                  {t('mobile.pin.step', { step: stage === 'create' ? 1 : 2 })}
                </Text>
              </View>
            )}
            <Text accessibilityRole="header" style={[styles.title, { color: c.ink, letterSpacing: i18n.language === 'hi' ? 0 : -1.3 }]}>
              {t(`mobile.pin.${stage}Title`)}
            </Text>
            <Text style={[styles.hint, { color: c.inkMuted }]}>{hint}</Text>
            <View style={styles.slots} accessible accessibilityLabel={t('mobile.pin.entered', { count: length })}>
              {Array.from({ length: MAX_PIN_LENGTH }, (_, i) => {
                const current = i === length;
                const filled = i < length;
                return (
                  <View
                    key={i}
                    aria-hidden
                    style={[
                      styles.slot,
                      {
                        backgroundColor: current || filled ? c.actionSoft : c.surface,
                        borderColor: current ? c.action : c.line,
                        borderWidth: current ? 2 : 1,
                      },
                    ]}
                  >
                    <View style={[filled ? styles.dot : styles.dash, { backgroundColor: filled || current ? c.action : c.inkSubtle }]} />
                  </View>
                );
              })}
            </View>
            {error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.error, { color: c.danger }]}>{error}</Text>}
          </View>

          <View style={[styles.controls, { backgroundColor: c.surface, borderColor: c.line, paddingBottom: space.lg + bottom }]}>
            <View style={styles.pad}>
              {KEY_ROWS.map((row) => (
                <View key={row[1]} style={styles.row}>
                  {row.map((key) => {
                    if (!key) return <View key="blank" style={styles.cell} />;
                    const deleting = key === 'delete';
                    const inactive = busy || (deleting && length === 0);
                    return (
                      <View key={key} style={styles.cell}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={deleting ? t('mobile.pin.delete') : key}
                          accessibilityState={{ disabled: inactive }}
                          disabled={inactive}
                          onPress={() => onKey(key)}
                          style={({ pressed }) => [
                            styles.key,
                            {
                              backgroundColor: pressed ? c.actionSoft : deleting ? 'transparent' : scheme === 'dark' ? c.page : c.surfaceSunken,
                              borderColor: scheme === 'outdoor' && !deleting ? c.lineStrong : 'transparent',
                            },
                          ]}
                        >
                          <Text aria-hidden style={[deleting ? styles.delete : styles.digit, { color: deleting ? c.inkMuted : c.ink }]}>
                            {deleting ? '⌫' : key}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(`mobile.pin.${stage}Action`)}
              accessibilityState={{ disabled, busy }}
              disabled={disabled}
              onPress={onSubmit}
              style={({ pressed }) => [styles.primary, { backgroundColor: disabled ? c.surfaceSunken : c.action, opacity: pressed ? 0.85 : 1 }]}
            >
              {busy && <ActivityIndicator color={c.inkMuted} />}
              <Text style={[styles.actionText, { color: disabled ? c.inkMuted : c.actionInk }]}>{t(`mobile.pin.${stage}Action`)}</Text>
            </Pressable>
            {stage === 'unlock' && (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                accessibilityState={{ disabled: busy }}
                onPress={onRecover}
                style={({ pressed }) => [styles.recover, { opacity: pressed ? 0.7 : 1 }]}
              >
                <Text style={[styles.recoverText, { color: c.action }]}>{t('mobile.pin.forgot')}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  frame: { width: '100%', maxWidth: 440, flexGrow: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: space.lg, marginHorizontal: space.xl, borderBottomWidth: StyleSheet.hairlineWidth },
  mark: { width: 32, height: 32 },
  wordmark: { flexShrink: 1, fontSize: type.lg, fontWeight: '700', letterSpacing: -0.4 },
  intro: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.xl, paddingVertical: space.xxl },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: space.md },
  stepLabel: { flexShrink: 1, fontWeight: '600', fontSize: type.xs },
  track: { flexDirection: 'row', gap: 3 },
  segment: { width: 15, height: 3, borderRadius: 2 },
  title: { fontSize: 36, fontWeight: '700' },
  hint: { marginTop: space.sm, fontSize: type.md, lineHeight: 24 },
  slots: { flexDirection: 'row', gap: space.sm, marginTop: space.xl },
  slot: { flex: 1, height: 48, maxWidth: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dash: { width: 8, height: 2, borderRadius: 1 },
  error: { marginTop: space.md, fontSize: type.sm, lineHeight: 21 },
  controls: { borderTopLeftRadius: 30, borderTopRightRadius: 30, borderTopWidth: 1, paddingHorizontal: space.xl, paddingTop: space.xl },
  pad: { width: '100%', maxWidth: 312, alignSelf: 'center', gap: space.sm },
  row: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  key: { width: 66, maxWidth: '100%', minHeight: 62, justifyContent: 'center', alignItems: 'center', borderRadius: 26, borderWidth: 1 },
  digit: { fontSize: 30, fontWeight: '500', fontVariant: ['tabular-nums'], textAlign: 'center' },
  delete: { fontSize: 25, textAlign: 'center' },
  primary: { minHeight: 54, marginTop: space.xl, padding: space.md, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  actionText: { fontWeight: '700', fontSize: type.md, textAlign: 'center', flexShrink: 1 },
  recover: { minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  recoverText: { fontSize: type.sm, fontWeight: '600', textAlign: 'center' },
});
