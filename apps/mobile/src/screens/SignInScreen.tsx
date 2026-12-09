import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Languages, MessageSquareText } from 'lucide-react-native';
import { ApiError, NetworkError } from '@khel/api-client';
import { loginPhoneSchema } from '@khel/core';
import { platformName, useApp } from '../state/AppContext';
import { Button, Field, Icon, T } from '../components/ui';
import { BrandMark, TricolourRule } from '../components/brand';
import { CalendarDate } from '../components/CalendarDate';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space, TOUCH } from '../theme/tokens';
import { haptic } from '../lib/haptics';

const RESEND_SECONDS = 30;

/**
 * First use on a phone: mobile number, then the SMS code. Registers this phone as a device. Continues
 * the first launch's night canvas (Raat) with the form on a chalk sheet in the thumb zone.
 */
export function SignInScreen() {
  const { t } = useTranslation();
  const { c, scheme } = useTheme();
  const { height } = useWindowDimensions();
  const { client, signedIn, setPrefs, prefs } = useApp();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const explain = (err: unknown) => {
    if (err instanceof NetworkError) return t('errors.cantReach');
    if (err instanceof ApiError) return err.message;
    return t('common.somethingWentWrong');
  };

  async function sendCode() {
    const parsed = loginPhoneSchema.safeParse(phone);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('errors.validation'));
      haptic.warn();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await client.auth.requestOtp(parsed.data);
      setDemoCode(r.demoCode ?? null);
      setStep('code');
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(explain(err));
      haptic.warn();
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      const tokens = await client.auth.verifyOtp({
        phone: loginPhoneSchema.parse(phone),
        code: code.trim(),
        platform: platformName(),
        deviceName: `${Platform.OS} ${String(Platform.Version)}`,
      });
      haptic.success();
      await signedIn(tokens);
    } catch (err) {
      setError(explain(err));
      haptic.warn();
      setBusy(false);
    }
  }

  const otherLanguage = prefs.language === 'hi' ? 'English' : 'हिन्दी';

  return (
    <View style={{ flex: 1, backgroundColor: c.rail }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <SafeAreaView
            edges={['top', 'left', 'right']}
            style={{ paddingHorizontal: space.xl, paddingBottom: space.xxl }}
          >
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                rowGap: space.sm,
                minHeight: TOUCH + 8,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexShrink: 1 }}>
                <BrandMark size={30} color="#ffffff" />
                <T weight="700" size="lg" style={{ color: '#ffffff' }}>
                  {t('app.name')}
                </T>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={otherLanguage}
                onPress={() => void setPrefs({ language: prefs.language === 'hi' ? 'en' : 'hi' })}
                style={({ pressed }) => ({
                  minHeight: TOUCH,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: space.md,
                  borderRadius: radius.pill,
                  backgroundColor: pressed ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.06)',
                })}
              >
                <Icon icon={Languages} size={16} color={c.railInk} />
                <T size="sm" weight="600" style={{ color: c.railInk }}>
                  {otherLanguage}
                </T>
              </Pressable>
              <CalendarDate inverse />
            </View>
            <View style={{ marginTop: Math.max(space.xl, height * 0.08), gap: space.md }}>
              <TricolourRule width={36} />
              <T variant="display" role="header" style={{ color: '#ffffff' }}>
                {t('auth.signInTitle')}
              </T>
              <T style={{ color: c.railInk }}>{t('mobile.app.tagline')}</T>
            </View>
          </SafeAreaView>

          {/* The form sits on a chalk sheet in the lower half: reachable with one thumb. */}
          <View
            style={{
              flexGrow: 1,
              // Dark mode: the raised surface, so the sheet stands off the night canvas.
              backgroundColor: scheme === 'dark' ? c.surface : c.page,
              borderTopLeftRadius: radius.sheet + 8,
              borderTopRightRadius: radius.sheet + 8,
              paddingHorizontal: space.xl,
              paddingTop: space.xl,
              paddingBottom: space.xxxl,
              gap: space.lg,
            }}
          >
            <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: space.lg }}>
              {step === 'phone' ? (
                <>
                  <Field
                    label={t('auth.phone')}
                    hint={t('authx.phoneHint')}
                    error={error}
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    maxLength={14}
                    onSubmitEditing={sendCode}
                  />
                  <Button
                    label={t('auth.sendOtp')}
                    icon={MessageSquareText}
                    onPress={sendCode}
                    loading={busy}
                  />
                </>
              ) : (
                <>
                  <T tone="muted">{t('auth.otpSent', { phone })}</T>
                  {demoCode ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: space.sm,
                        padding: space.md,
                        borderRadius: radius.card,
                        backgroundColor: c.insightSoft,
                      }}
                    >
                      <T size="sm" weight="600" tone="insight" selectable>
                        {t('authx.demoCode', { code: demoCode })}
                      </T>
                    </View>
                  ) : null}
                  <Field
                    label={t('authx.codeLabel')}
                    error={error}
                    value={code}
                    onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                    maxLength={6}
                    onSubmitEditing={verify}
                    style={{ letterSpacing: 6, fontVariant: ['tabular-nums'] }}
                  />
                  <Button
                    label={t('auth.verify')}
                    onPress={verify}
                    loading={busy}
                    disabled={code.length !== 6}
                  />
                  <View
                    style={{
                      flexDirection: 'row',
                      gap: space.sm,
                      flexWrap: 'wrap',
                      justifyContent: 'center',
                    }}
                  >
                    <Button
                      variant="ghost"
                      compact
                      label={wait > 0 ? t('authx.resendIn', { seconds: wait }) : t('authx.resend')}
                      disabled={wait > 0 || busy}
                      onPress={sendCode}
                    />
                    <Button
                      variant="ghost"
                      compact
                      label={t('authx.changeNumber')}
                      onPress={() => {
                        setStep('phone');
                        setCode('');
                        setError(null);
                      }}
                    />
                  </View>
                </>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
