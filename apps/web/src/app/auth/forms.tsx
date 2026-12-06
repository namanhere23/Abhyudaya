import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, NetworkError } from '@khel/api-client';
import { loginPhoneSchema } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/fields';
import { useSession } from '../../lib/session';

function useErrorText() {
  const { t } = useTranslation();
  return (err: unknown): string => {
    if (err instanceof NetworkError) return t('errors.cantReach');
    if (err instanceof ApiError) return err.problem?.detail ?? err.problem?.title ?? t('states.errorBody');
    return t('states.errorBody');
  };
}

function CodeStep({
  hint,
  demoCode,
  busy,
  error,
  onSubmit,
  onBack,
  backLabel,
  onResend,
}: {
  hint: string;
  demoCode?: string;
  busy: boolean;
  error?: string;
  onSubmit: (code: string) => void;
  onBack: () => void;
  backLabel: string;
  onResend?: () => void;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(30);
  useEffect(() => {
    if (wait <= 0) return;
    const h = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(h);
  }, [wait]);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(code);
      }}
    >
      <p className="text-sm text-ink-muted">{hint}</p>
      {demoCode && (
        <p className="rounded-[var(--radius-input)] bg-insight-soft px-3 py-2 text-sm text-ink">
          {t('authx.demoCode', { code: demoCode })}
        </p>
      )}
      <Field label={t('authx.codeLabel')} error={error}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            pattern="\d{6}"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            className="h-12 text-center text-2xl tracking-[0.5em] tabular"
          />
        )}
      </Field>
      <Button type="submit" size="lg" loading={busy} disabled={code.length !== 6}>
        {t('auth.verify')}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onBack} className="font-medium text-action hover:underline">
          {backLabel}
        </button>
        {onResend &&
          (wait > 0 ? (
            <span className="text-ink-muted tabular">{t('authx.resendIn', { seconds: wait })}</span>
          ) : (
            <button
              type="button"
              className="font-medium text-action hover:underline"
              onClick={() => {
                setWait(30);
                onResend();
              }}
            >
              {t('authx.resend')}
            </button>
          ))}
      </div>
    </form>
  );
}

/** Coaches, athletes and guardians: mobile number + SMS code. */
export function OtpSignIn({ onDone }: { onDone?: () => void }) {
  const { t } = useTranslation();
  const { client, signedIn } = useSession();
  const errorText = useErrorText();
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState<{ phone: string; demoCode?: string } | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const request = async (e?: FormEvent) => {
    e?.preventDefault();
    const parsed = loginPhoneSchema.safeParse(phone);
    if (!parsed.success) {
      setError(t('authx.phoneHint'));
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      const r = await client.auth.requestOtp(parsed.data);
      setSent({ phone: parsed.data, demoCode: r.demoCode });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (code: string) => {
    if (!sent) return;
    setBusy(true);
    setError(undefined);
    try {
      await client.auth.verifyOtp({ phone: sent.phone, code, platform: 'web' });
      await signedIn();
      onDone?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <CodeStep
        hint={t('auth.otpSent', { phone: `+91 ${sent.phone.slice(0, 5)} ${sent.phone.slice(5)}` })}
        demoCode={sent.demoCode}
        busy={busy}
        error={error}
        onSubmit={(c) => void verify(c)}
        onBack={() => {
          setSent(null);
          setError(undefined);
        }}
        backLabel={t('authx.changeNumber')}
        onResend={() => void request()}
      />
    );
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void request(e)}>
      <Field label={t('auth.phone')} hint={t('authx.phoneHint')} error={error}>
        {({ id, describedBy, invalid }) => (
          <div className="flex">
            <span className="flex h-12 items-center rounded-s-[var(--radius-input)] border border-e-0 border-line-strong bg-sunken px-3 text-base text-ink-muted">
              +91
            </span>
            <Input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-12 rounded-s-none text-lg tabular"
            />
          </div>
        )}
      </Field>
      <Button type="submit" size="lg" loading={busy}>
        {t('auth.sendOtp')}
      </Button>
    </form>
  );
}

/** Officials: email or mobile + password, then an SMS code when the account requires it. */
export function PasswordSignIn({ onDone }: { onDone?: () => void }) {
  const { t } = useTranslation();
  const { client, signedIn } = useSession();
  const errorText = useErrorText();
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<{ id: string; demoCode?: string } | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const r = await client.auth.login({ login: login.trim(), password, platform: 'web' });
      if (r.otpRequired) setChallenge({ id: r.challengeId, demoCode: r.demoCode });
      else {
        await signedIn();
        onDone?.();
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (code: string) => {
    if (!challenge) return;
    setBusy(true);
    setError(undefined);
    try {
      await client.auth.loginOtp({ challengeId: challenge.id, code });
      await signedIn();
      onDone?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (challenge)
    return (
      <CodeStep
        hint={t('authx.secondStep')}
        demoCode={challenge.demoCode}
        busy={busy}
        error={error}
        onSubmit={(c) => void verify(c)}
        onBack={() => {
          setChallenge(null);
          setError(undefined);
        }}
        backLabel={t('common.back')}
      />
    );
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
      <Field label={t('auth.email')}>
        {({ id }) => (
          <Input
            id={id}
            autoComplete="username"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            className="h-12"
            required
          />
        )}
      </Field>
      <Field label={t('auth.password')} error={error}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="password"
            autoComplete="current-password"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-12"
            required
          />
        )}
      </Field>
      <Button type="submit" size="lg" loading={busy}>
        {t('authx.signIn')}
      </Button>
    </form>
  );
}
