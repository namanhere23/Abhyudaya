import { Link } from 'react-router';
import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { useSession } from '../../lib/session';
import { navFor } from '../routes';
import { positionTitle } from '../shell/TopBar';
import { Skeleton } from '../../components/ui/states';

const DashboardView = lazy(() =>
  import('../../features/dashboards').then((m) => ({ default: m.DashboardView })),
);

/**
 * Role home: the greeting, then the role's own dashboard (institution, district, division or state) for
 * positions that can view one, and shortcuts to the user's pages.
 */
export function HomePage() {
  const { t, i18n } = useTranslation();
  const { me, can } = useSession();
  if (!me) return null;
  const lang = i18n.language;
  const name = lang === 'hi' && me.user.displayNameHi ? me.user.displayNameHi : me.user.displayName;
  const caps = Object.entries(me.capabilities).sort(([a], [b]) =>
    t(`capability.${a}`).localeCompare(t(`capability.${b}`)),
  );
  const shortcuts = navFor(can, me.demo).filter((n) => n.path !== '/');

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {t('home.greeting', { name: name.split(' ')[0] })}
        </h1>
        <p className="mt-1 text-ink-muted">
          {t('home.scopeLine', { position: positionTitle(me.position, lang) })}
        </p>
      </header>

      {can('dashboards.view') !== undefined && (
        <Suspense fallback={<Skeleton className="h-64" />}>
          <DashboardView target={{}} compact />
        </Suspense>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title={t('home.comingUp')} />
          <CardBody>
            <p className="max-w-[60ch] text-ink-muted">{t('home.comingUpBody')}</p>
            {shortcuts.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-2">
                {shortcuts.map((s) => {
                  const Icon = s.icon;
                  return (
                    <li key={s.path}>
                      <Link
                        to={s.path}
                        className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-input)] border border-line-strong px-3 text-sm font-medium hover:bg-sunken"
                      >
                        <Icon aria-hidden className="size-4" />
                        {t(s.labelKey)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t('home.capabilities')} description={t(`roles.${me.position.role}`)} />
          <ul className="divide-y divide-line">
            {caps.map(([cap, rule]) => (
              <li key={cap} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                <span>{t(`capability.${cap}`)}</span>
                <Badge>{t(`rule.${rule}`)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
