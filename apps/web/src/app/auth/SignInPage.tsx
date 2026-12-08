import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { Tabs } from '../../components/ui/Tabs';
import { useSession } from '../../lib/session';
import { IDLE_SIGNED_OUT_KEY } from '../../lib/idle';
import { BrandLockup } from '../../components/brand/BrandMark';
import { StaticPoster } from '../../features/landing/StaticPoster';
import { LanguageToggle } from '../shell/TopBar';
import { PersonaList } from '../shell/PersonaDialog';
import { CalendarDate } from '../../components/layout/CalendarDate';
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
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[var(--ab-chalk-950)] px-12 py-12 text-white lg:flex">
        {/* Size the dawn by panel width so a tall persona list cannot crop its sun. */}
        <div className="pointer-events-none absolute inset-x-0 top-[65%] aspect-[1000/680] -translate-y-1/2 [mask-image:linear-gradient(90deg,transparent,black_12%,black_76%,transparent)] forced-colors:hidden">
          <StaticPoster placement="sign-in" />
        </div>
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-[var(--ab-chalk-950)]/90 via-[var(--ab-chalk-950)]/60 to-[var(--ab-chalk-950)]/10"
        />
        <Link to="/welcome" className="relative self-start rounded-[var(--radius-input)]">
          <BrandLockup inverse />
        </Link>
        <div className="relative max-w-[32rem]">
          <p className="display text-4xl text-balance xl:text-5xl">{t('authx.brandStatement')}</p>
        </div>
        <div className="relative text-sm text-rail-ink">
          <span aria-hidden className="tricolour-rule mb-4 block w-12 rounded-full" />
          <p lang="hi">खेल निदेशालय, उत्तर प्रदेश</p>
          <p lang="en">Directorate of Sports, Uttar Pradesh</p>
        </div>
      </aside>

      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="mb-3 self-end"><CalendarDate /></div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link to="/welcome" className="rounded-[var(--radius-input)] lg:hidden">
              <BrandLockup />
            </Link>
            <Link
              to="/welcome"
              className="hidden items-center gap-1.5 text-sm font-medium text-ink-muted transition-colors hover:text-ink lg:inline-flex"
            >
              <ArrowLeft aria-hidden className="size-4" />
              {t('authx.backHome')}
            </Link>
          </div>
          <LanguageToggle value={i18n.language === 'hi' ? 'hi' : 'en'} />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('auth.signInTitle')}</h1>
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
