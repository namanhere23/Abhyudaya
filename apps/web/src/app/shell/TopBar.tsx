import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Bell, Check, ChevronDown, LogOut, Map as MapIcon, MonitorPlay, Users } from 'lucide-react';
import type { Lang } from '@khel/i18n';
import type { PositionSummary } from '@khel/core';
import { Popover } from '../../components/ui/overlays';
import { Avatar } from '../../components/ui/misc';
import { Switch } from '../../components/ui/fields';
import { useToast } from '../../components/ui/Toast';
import { IconButton } from '../../components/ui/Button';
import { setLanguage } from '../../lib/i18n';
import { THEMES, type Theme } from '../../lib/preferences';
import { useSession } from '../../lib/session';
import { cn } from '../../lib/cn';
import { NotificationList } from '../../features/alerts/NotificationsPage';
import { GlobalSearch } from './GlobalSearch';
import { PersonaDialog } from './PersonaDialog';
import { DemoTour } from './DemoTour';

export interface TopBarProps {
  theme: Theme;
  onTheme: (t: Theme) => void;
  presenter: boolean;
  onPresenter: (on: boolean) => void;
}

export function positionTitle(p: PositionSummary, lang: string): string {
  return lang === 'hi' && p.titleHi ? p.titleHi : p.title;
}

export function TopBar({ theme, onTheme, presenter, onPresenter }: TopBarProps) {
  const { t, i18n } = useTranslation();
  const { me, client, signedIn, signOut } = useSession();
  const toast = useToast();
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

  const switchTo = async (p: PositionSummary) => {
    if (p.id === me.position.id) return;
    try {
      await client.auth.switchPosition(p.id);
      await signedIn();
      toast({ message: `${t('shell.actingAs')} ${positionTitle(p, lang)}`, tone: 'success' });
    } catch {
      toast({ message: t('errors.cantReach'), tone: 'error' });
    }
  };

  return (
    <header className="sticky top-0 z-20 flex h-[var(--topbar-height)] items-center gap-2 border-b border-line bg-surface/95 px-3 backdrop-blur sm:gap-3 sm:px-5">
      <div className="min-w-0 flex-1">
        <GlobalSearch />
      </div>

      {/* Scope switcher: which position (and therefore which scope) you are acting in. */}
      <Popover
        trigger={
          <button
            type="button"
            className="hidden h-10 max-w-64 items-center gap-2 rounded-[var(--radius-input)] px-2.5 text-start hover:bg-sunken lg:flex"
          >
            {/* The visible "Acting as …" stays part of the name (WCAG 2.5.3); the action is said first. */}
            <span className="sr-only">{t('shell.switchPosition')}:</span>
            <span className="min-w-0">
              <span className="block text-xs text-ink-muted">{t('shell.actingAs')}</span>
              <span className="block truncate text-sm font-medium text-ink">
                {positionTitle(me.position, lang)}
              </span>
            </span>
            {me.positions.length > 1 && (
              <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-muted" />
            )}
          </button>
        }
        className="w-72"
      >
        <p className="mb-2 text-xs font-semibold text-ink-muted">{t('shell.switchPosition')}</p>
        <ul className="flex flex-col">
          {me.positions.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => void switchTo(p)}
                className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-input)] px-2 py-2 text-start text-sm hover:bg-sunken"
              >
                <span>
                  <span className="block font-medium">{positionTitle(p, lang)}</span>
                  <span className="block text-xs text-ink-muted">{t(`roles.${p.role}`)}</span>
                </span>
                {p.id === me.position.id && <Check aria-hidden className="size-4 text-action" />}
              </button>
            </li>
          ))}
        </ul>
      </Popover>

      <LanguageToggle value={lang === 'hi' ? 'hi' : 'en'} />

      <Popover
        trigger={
          <IconButton
            label={
              unread
                ? `${t('common.notifications')}: ${t('alerts.notifications.unread', { count: unread })}`
                : t('common.notifications')
            }
            className="relative"
          >
            <Bell aria-hidden className="size-5" />
            {unread > 0 && (
              <span
                aria-hidden
                className="absolute -end-0.5 -top-0.5 min-w-4 rounded-full bg-action px-1 text-[10px] leading-4 font-semibold text-action-ink tabular"
              >
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </IconButton>
        }
        className="w-80"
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
        className="w-72"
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
                  'h-8 rounded-[4px] text-xs font-medium',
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

export function LanguageToggle({ value }: { value: Lang }) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className="flex h-9 shrink-0 rounded-[var(--radius-input)] border border-line p-0.5"
    >
      {(['en', 'hi'] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={value === l}
          onClick={() => void setLanguage(l)}
          className={cn(
            'min-w-9 rounded-[4px] px-2 text-sm font-medium',
            value === l ? 'bg-action text-action-ink' : 'text-ink-muted hover:text-ink',
          )}
        >
          {l === 'en' ? 'EN' : 'हि'}
        </button>
      ))}
    </div>
  );
}
