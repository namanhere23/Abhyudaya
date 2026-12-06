import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApp } from '../state/AppContext';
import { Button, Screen, T } from '../components/ui';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space, TOUCH, type } from '../theme/tokens';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const;

function Keypad({ onKey }: { onKey: (k: string) => void }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.md, maxWidth: 300, alignSelf: 'center' }}>
      {KEYS.map((k, i) =>
        k === '' ? (
          <View key={i} style={{ width: 80, height: TOUCH + 12 }} />
        ) : (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityLabel={k === 'del' ? t('mobile.pin.delete') : k}
            onPress={() => onKey(k)}
            style={({ pressed }) => ({
              width: 80,
              height: TOUCH + 12,
              borderRadius: radius.card,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? c.actionSoft : c.surface,
              borderWidth: 1,
              borderColor: c.line,
            })}
          >
            <Text style={{ color: c.ink, fontSize: type.xl, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
              {k === 'del' ? '⌫' : k}
            </Text>
          </Pressable>
        ),
      )}
    </View>
  );
}

function Dots({ length, max }: { length: number; max: number }) {
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={`${length} / ${max}`} style={{ flexDirection: 'row', gap: space.md, justifyContent: 'center' }}>
      {Array.from({ length: max }, (_, i) => (
        <View
          key={i}
          style={{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: c.action, backgroundColor: i < length ? c.action : 'transparent' }}
        />
      ))}
    </View>
  );
}

const MAX = 6;
const MIN = 4;

/** Choose a PIN (twice), used to open the app offline. */
export function CreatePinScreen() {
  const { t } = useTranslation();
  const { createPin } = useApp();
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const key = (k: string) => setPin((p) => (k === 'del' ? p.slice(0, -1) : p.length < MAX ? p + k : p));
  async function next() {
    if (first === null) {
      setFirst(pin);
      setPin('');
      setError(null);
      return;
    }
    if (pin !== first) {
      setError(t('mobile.pin.mismatch'));
      setFirst(null);
      setPin('');
      return;
    }
    setBusy(true);
    await createPin(pin);
  }
  return (
    <Screen>
      <T size="xl" weight="700" role="header">
        {first === null ? t('mobile.pin.createTitle') : t('mobile.pin.confirmTitle')}
      </T>
      <T tone="muted">{t('mobile.pin.createHint')}</T>
      <Dots length={pin.length} max={MAX} />
      {error ? <T tone="danger">{error}</T> : null}
      <Keypad onKey={key} />
      <Button label={t('common.next')} onPress={next} disabled={pin.length < MIN} loading={busy} />
    </Screen>
  );
}

/** Opening the app: PIN check on the phone itself, so it works with no network. */
export function UnlockScreen() {
  const { t } = useTranslation();
  const { unlock, session, signInAgain, prefs } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const name = (prefs.language === 'hi' && session?.nameHi) || session?.name || '';

  async function submit(value: string) {
    const r = await unlock(value);
    if (!r.ok) {
      setPin('');
      setError(r.lockedOut ? t('mobile.pin.locked') : t('mobile.pin.wrong', { count: r.remaining }));
    }
  }
  const key = (k: string) => {
    const next = k === 'del' ? pin.slice(0, -1) : pin.length < MAX ? pin + k : pin;
    setPin(next);
  };
  return (
    <Screen>
      <T size="xl" weight="700" role="header">
        {t('mobile.pin.unlockTitle')}
      </T>
      <T tone="muted">{t('mobile.pin.unlockHint', { name })}</T>
      <Dots length={pin.length} max={MAX} />
      {error ? (
        <T tone="danger" style={{ textAlign: 'center' }}>
          {error}
        </T>
      ) : null}
      <Keypad onKey={key} />
      <Button label={t('common.confirm')} onPress={() => void submit(pin)} disabled={pin.length < MIN} />
      <Button variant="ghost" label={t('mobile.pin.forgot')} onPress={() => void signInAgain()} />
    </Screen>
  );
}
