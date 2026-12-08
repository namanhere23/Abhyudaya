import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation } from 'react-router';
import { Tabs } from '../../components/ui/Tabs';
import { useSession } from '../../lib/session';
import { IDLE_SIGNED_OUT_KEY } from '../../lib/idle';
import { BrandMark } from '../shell/Sidebar';
import { LanguageToggle } from '../shell/TopBar';
import { PersonaList } from '../shell/PersonaDialog';
import { OtpSignIn, PasswordSignIn } from './forms';

export function useServerInfo() {
  const { client } = useSession();
  return useQuery({
    queryKey: ['health'],
    queryFn: () =>
      client.get<{ status: string; version: string; demo: boolean }>('/health', undefined, { auth: false }),
    staleTime: 300_000,
    retry: 1,
  });
}

/** Minutes of inactivity after which the console signed the user out, shown once on this page. */
function useIdleSignOutNotice(): string | null {
  const [minutes] = useState(() => {
    try {
      return sessionStorage.getItem(IDLE_SIGNED_OUT_KEY);
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.removeItem(IDLE_SIGNED_OUT_KEY);
    } catch {
      // nothing to clear
    }
  }, []);
  return minutes;
}

export function SignInPage() {
  const { t, i18n } = useTranslation();
  const { status } = useSession();
  const location = useLocation();
  const server = useServerInfo();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const idleMinutes = useIdleSignOutNotice();
  if (status === 'ready') return <Navigate to={from} replace />;

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-rail px-12 py-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <BrandMark className="size-10 text-white" />
          <span className="text-lg font-semibold">{t('app.name')}</span>
        </div>
        <div className="max-w-[30rem]">
          <p className="text-[2rem] leading-[1.2] font-semibold tracking-tight text-balance">
            {t('authx.brandStatement')}
          </p>
        </div>
        <div className="text-sm text-rail-ink">
          <p lang="hi">खेल निदेशालय, उत्तर प्रदेश</p>
          <p lang="en">Directorate of Sports, Uttar Pradesh</p>
        </div>
        {/* Lane lines: the running track the product is named after, drawn quietly behind the text. */}
        <svg
          aria-hidden
          className="pointer-events-none absolute -right-24 -bottom-24 h-[28rem] w-[28rem] opacity-[0.09]"
          viewBox="0 0 400 400"
        >
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <circle key={i} cx="400" cy="400" r={140 + i * 40} fill="none" stroke="white" strokeWidth="2" />
          ))}
        </svg>
      </aside>

      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 lg:invisible">
            <BrandMark className="size-8 text-action" />
            <span className="font-semibold">{t('app.name')}</span>
          </div>
          <LanguageToggle value={i18n.language === 'hi' ? 'hi' : 'en'} />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="text-2xl font-semibold tracking-tight">{t('auth.signInTitle')}</h1>
          <p className="mt-1 mb-6 text-sm text-ink-muted lg:hidden">{t('authx.department')}</p>
          {idleMinutes && (
            <p
              role="status"
              className="mb-4 rounded-[var(--radius-input)] border border-line bg-sunken px-3 py-2 text-sm lg:mt-4"
            >
              {t('auth.idleSignedOut', { minutes: idleMinutes })}
            </p>
          )}
          <div className="lg:mt-6">
            <Tabs
              label={t('auth.signInTitle')}
              items={[
                { value: 'otp', label: t('auth.coachSignIn'), content: <OtpSignIn /> },
                { value: 'password', label: t('auth.officialSignIn'), content: <PasswordSignIn /> },
              ]}
            />
          </div>
          {server.data?.demo && (
            <section aria-labelledby="personas" className="mt-10 border-t border-line pt-6">
              <h2 id="personas" className="text-base font-semibold">
                {t('auth.demoPersonas')}
              </h2>
              <p className="mt-1 mb-4 text-sm text-ink-muted">{t('authx.personasIntro')}</p>
              <PersonaList />
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
