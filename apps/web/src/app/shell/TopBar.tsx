import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Bell, LogOut, Map as MapIcon, MonitorPlay, Moon, Sun, Users } from 'lucide-react';
import type { Lang } from '@khel/i18n';
import { Popover } from '../../components/ui/overlays';
import { Avatar } from '../../components/ui/misc';
import { Switch } from '../../components/ui/fields';
import { IconButton } from '../../components/ui/Button';
import { setLanguage } from '../../lib/i18n';
import { THEMES, type Theme } from '../../lib/preferences';
import { useSession } from '../../lib/session';
import { cn } from '../../lib/cn';
import { NotificationList } from '../../features/alerts/NotificationsPage';
import { GlobalSearch } from './GlobalSearch';
import { PersonaDialog } from './PersonaDialog';
import { DemoTour } from './DemoTour';
import { PositionSwitcher, positionTitle } from './PositionSwitcher';
import { BrandMark } from '../../components/brand/BrandMark';
export { positionTitle } from './PositionSwitcher';

export interface TopBarProps {
  theme: Theme;
  onTheme: (t: Theme) => void;
  presenter: boolean;
  onPresenter: (on: boolean) => void;
}

export function TopBar({ theme, onTheme, presenter, onPresenter }: TopBarProps) {
  const { t, i18n } = useTranslation();
  const { me, client, signOut } = useSession();
  const [personas, setPersonas] = useState(false);
  const [tour, setTour] = useState(false);
  // Same query as the bell's list, so opening it costs nothing; refreshed every minute.
  const inbox = useQuery({
    queryKey: ['alerts', 'notifications', 8],
    queryFn: () => client.notifications.list({ limit: 8 }),
    enabled: !!me,
    refetchInterval: 60_000,
  });
  const unread = inbox.data?.unread ?? 0;
  if (!me) return null;
  const lang = i18n.language;
  const userName = lang === 'hi' && me.user.displayNameHi ? me.user.displayNameHi : me.user.displayName;

  return (
    <header className="sticky top-0 z-20 flex min-h-[var(--topbar-height)] flex-wrap items-center gap-x-1 border-b border-line bg-surface px-3 py-2 sm:gap-x-2 sm:px-6 lg:flex-nowrap xl:px-10">
      <Link to="/" aria-label={t('app.name')} className="shrink-0 rounded-[var(--radius-input)] md:hidden">
        <BrandMark className="size-8 text-action" />
      </Link>
      <div className="console-search min-w-0 flex-1">
        <GlobalSearch />
      </div>

      <div className="order-last mt-2 w-full border-t border-line pt-1 lg:order-none lg:mt-0 lg:w-auto lg:min-w-40 lg:border-0 lg:pt-0">
        <PositionSwitcher />
      </div>

      <LanguageToggle value={lang === 'hi' ? 'hi' : 'en'} />
      <IconButton
        label={`${t('common.theme')}: ${t('shell.theme_dark')}`}
        aria-pressed={theme === 'dark'}
        variant="secondary"
        onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}
      >
        {theme === 'dark' ? (
          <Sun aria-hidden className="size-[18px]" />
        ) : (
          <Moon aria-hidden className="size-[18px]" />
        )}
      </IconButton>

      <Popover
        trigger={
          <IconButton
            label={
              unread
                ? `${t('common.notifications')}: ${t('alerts.notifications.unread', { count: unread })}`
                : t('common.notifications')
            }
            className="min-w-fit flex-col"
          >
            {unread > 0 && (
              <span
                aria-hidden
                className="z-1 -mb-1 min-w-4 self-end rounded-full bg-action px-1 text-center text-[10px] leading-[14px] font-semibold text-action-ink tabular"
              >
                {unread}
              </span>
            )}
            <Bell aria-hidden className="size-5 shrink-0" />
          </IconButton>
        }
        className="w-80 max-w-[calc(100vw-2rem)]"
      >
        <NotificationList limit={8} compact />
        <Link to="/notifications" className="mt-2 block text-sm font-medium text-action hover:underline">
          {t('alerts.notifications.viewAll')}
        </Link>
      </Popover>

      <Popover
        trigger={
          <button type="button" className="rounded-full">
            {/* Named by hidden text, not aria-label, so the initials shown are not a mismatched label. */}
            <span className="sr-only">{`${t('common.profile')}: ${userName}`}</span>
            <Avatar name={me.user.displayName} />
          </button>
        }
        className="w-72 max-w-[calc(100vw-2rem)]"
      >
        <div className="border-b border-line pb-3">
          <p className="font-semibold">{userName}</p>
          <p className="text-sm text-ink-muted">{positionTitle(me.position, lang)}</p>
        </div>
        <fieldset className="border-b border-line py-3">
          <legend className="mb-2 text-xs font-semibold text-ink-muted">{t('common.theme')}</legend>
          <div className="grid grid-cols-3 gap-1 rounded-[var(--radius-input)] bg-sunken p-1">
            {THEMES.map((th) => (
              <button
                key={th}
                type="button"
                aria-pressed={theme === th}
                onClick={() => onTheme(th)}
                className={cn(
                  'h-8 rounded-[6px] text-xs font-medium transition-colors',
                  theme === th ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink',
                )}
              >
                {t(`shell.theme_${th}`).split(' (')[0]}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1 py-3">
          <Switch
            checked={presenter}
            onCheckedChange={onPresenter}
            label={
              <span className="inline-flex items-center gap-2">
                <MonitorPlay aria-hidden className="size-4" />
                {t('shell.presenterMode')}
              </span>
            }
          />
        </div>
        {me.demo && (
          <button
            type="button"
            onClick={() => setPersonas(true)}
            className="flex w-full items-center gap-2 rounded-[var(--radius-input)] px-2 py-2 text-sm hover:bg-sunken"
          >
            <Users aria-hidden className="size-4" />
            {t('auth.switchPersona')}
          </button>
        )}
        {me.demo && (
          <button
            type="button"
            onClick={() => setTour(true)}
            className="flex w-full items-center gap-2 rounded-[var(--radius-input)] px-2 py-2 text-sm hover:bg-sunken"
          >
            <MapIcon aria-hidden className="size-4" />
            {t('demoTour.title')}
          </button>
        )}
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center gap-2 rounded-[var(--radius-input)] px-2 py-2 text-sm text-danger hover:bg-danger-soft"
        >
          <LogOut aria-hidden className="size-4" />
          {t('common.signOut')}
        </button>
      </Popover>
      {me.demo && <PersonaDialog open={personas} onOpenChange={setPersonas} />}
      {me.demo && <DemoTour open={tour} onOpenChange={setTour} />}
    </header>
  );
}

/** EN / हि switch. `inverse` is for dark backgrounds (the landing page's night sky). */
export function LanguageToggle({ value, inverse }: { value: Lang; inverse?: boolean }) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={cn(
        'flex h-9 shrink-0 rounded-[var(--radius-input)] border p-0.5',
        inverse ? 'border-white/20' : 'border-line',
      )}
    >
      {(['en', 'hi'] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={value === l}
          onClick={() => void setLanguage(l)}
          className={cn(
            'min-w-9 rounded-[6px] px-2 text-sm font-medium transition-colors',
            value === l
              ? inverse
                ? 'bg-white text-[var(--ab-chalk-900)]'
                : 'bg-action text-action-ink'
              : inverse
                ? 'text-white/70 hover:text-white'
                : 'text-ink-muted hover:text-ink',
          )}
        >
          {l === 'en' ? 'EN' : 'हि'}
        </button>
      ))}
    </div>
  );
}
