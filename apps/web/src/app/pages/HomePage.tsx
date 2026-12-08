import { Link } from 'react-router';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import { useSession } from '../../lib/session';
import { navFor } from '../routes';
import { positionTitle } from '../shell/PositionSwitcher';
import { withNotifications } from '../shell/navigation-presentation';
import { EmptyState, Skeleton } from '../../components/ui/states';
import { HOME_ACTIONS, homeMode } from './home-presentation';

const DashboardView = lazy(() =>
  import('../../features/dashboards').then((m) => ({ default: m.DashboardView })),
);
const TodayPage = lazy(() =>
  import('../../features/training/TodayPage').then((m) => ({ default: m.TodayPage })),
);
const PortalPage = lazy(() =>
  import('../../features/portal/PortalPage').then((m) => ({ default: m.PortalPage })),
);

/** A useful starting point for the acting position; every number is supplied by existing feature APIs. */
export function HomePage() {
  const { t, i18n } = useTranslation();
  const { me, can } = useSession();
  if (!me) return null;
  const name = i18n.language === 'hi' && me.user.displayNameHi ? me.user.displayNameHi : me.user.displayName;
  const mode = homeMode(me.position.role, can);
  const destinations = withNotifications(navFor(can, me.demo));
  const shortcuts = HOME_ACTIONS[mode].flatMap((path) => {
    const destination = destinations.find((item) => item.path === path);
    return destination ? [destination] : [];
  });

  return (
    <div className="flex flex-col gap-6">
      <header className="border-b border-line pb-5">
        <p className="mb-2 text-xs font-semibold text-ink-muted">
          {t('webUi.home.workspace', { role: t(`roles.${me.position.role}`) })}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t('home.greeting', { name: name.split(' ')[0] })}
        </h1>
        <p className="mt-2 max-w-[65ch] text-base text-ink">{t(`webUi.home.${mode}`)}</p>
        <p className="mt-1 text-sm text-ink-muted">
          {t('home.scopeLine', { position: positionTitle(me.position, i18n.language) })}
        </p>
      </header>

      {mode === 'coach' && (
        <Suspense fallback={<Skeleton className="h-64" />}>
          <TodayPage embedded />
        </Suspense>
      )}

      {mode !== 'family' && (mode !== 'coach' || shortcuts.length > 0) && (
        <section aria-labelledby="home-actions">
          <h2 id="home-actions" className="mb-3 text-sm font-semibold text-ink">
            {t('webUi.home.actions')}
          </h2>
          {shortcuts.length ? (
            <ul className="grid gap-x-6 divide-y divide-line border-y border-line sm:grid-cols-2 sm:divide-y-0">
              {shortcuts.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.path}>
                    <Link
                      to={item.path}
                      className="group flex min-h-14 items-center gap-3 py-3 text-sm font-medium text-action hover:underline"
                    >
                      <Icon aria-hidden className="size-5 shrink-0" />
                      <span className="min-w-0 flex-1">{t(item.labelKey)}</span>
                      <ArrowUpRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState>{t('webUi.home.noActions')}</EmptyState>
          )}
        </section>
      )}

      <Suspense fallback={<Skeleton className="h-64" />}>
        {mode === 'family' ? (
          <PortalPage embedded />
        ) : mode === 'official' ? (
          <section aria-labelledby="home-progress">
            <h2 id="home-progress" className="mb-3 text-lg font-semibold">
              {t('webUi.home.overview')}
            </h2>
            <DashboardView target={{}} compact />
          </section>
        ) : null}
      </Suspense>
    </div>
  );
}
