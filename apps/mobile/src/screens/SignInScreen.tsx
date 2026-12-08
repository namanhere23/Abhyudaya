import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ApiError, NetworkError } from '@khel/api-client';
import { loginPhoneSchema } from '@khel/core';
import { platformName, useApp } from '../state/AppContext';
import { Button, Field, Screen, T } from '../components/ui';
import { CalendarDate } from '../components/CalendarDate';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

const RESEND_SECONDS = 30;

/** First use on a phone: mobile number, then the SMS code. Registers this phone as a device. */
export function SignInScreen() {
  const { t } = useTranslation();
  const { c } = useTheme();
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
      await signedIn(tokens);
    } catch (err) {
      setError(explain(err));
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
      <Screen>
        <View style={{ backgroundColor: c.rail, marginHorizontal: -space.lg, marginTop: -space.lg, padding: space.xl, gap: space.sm }}>
          <CalendarDate inverse />
          <T size="xxl" weight="800" tone="inverse">
            {t('app.name')}
          </T>
          <T tone="inverse" style={{ opacity: 0.85 }}>
            {t('mobile.app.tagline')}
          </T>
        </View>
        <T size="xl" weight="700" role="header">
          {t('auth.signInTitle')}
        </T>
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
            <Button label={t('auth.sendOtp')} onPress={sendCode} loading={busy} />
          </>
        ) : (
          <>
            <T tone="muted">{t('auth.otpSent', { phone })}</T>
            {demoCode ? <T tone="action">{t('authx.demoCode', { code: demoCode })}</T> : null}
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
            />
            <Button label={t('auth.verify')} onPress={verify} loading={busy} disabled={code.length !== 6} />
            <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
              <Button
                variant="ghost"
                label={wait > 0 ? t('authx.resendIn', { seconds: wait }) : t('authx.resend')}
                disabled={wait > 0 || busy}
                onPress={sendCode}
              />
              <Button
                variant="ghost"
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
        <Button
          variant="ghost"
          label={prefs.language === 'hi' ? 'English' : 'हिन्दी'}
          onPress={() => void setPrefs({ language: prefs.language === 'hi' ? 'en' : 'hi' })}
        />
      </Screen>
    </KeyboardAvoidingView>
  );
}
