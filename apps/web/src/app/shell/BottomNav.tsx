import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Menu } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Drawer } from '../../components/ui/overlays';
import type { NavEntry } from './Sidebar';
import { activeNavigationPath, navigationGroups } from './navigation-presentation';

/** Primary tasks follow the acting role; every other authorized destination stays in More. */
export function BottomNav({ items, primaryPaths }: { items: NavEntry[]; primaryPaths: string[] }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const primary = primaryPaths
    .map((path) => items.find((item) => item.path === path))
    .filter((item): item is NavEntry => !!item)
    .slice(0, 4);
  const rest = items.filter((item) => !primary.includes(item));
  const active =
    pathname === '/' && !primaryPaths.includes('/')
      ? primary[0]?.path
      : activeNavigationPath(pathname, items);
  const inMore = rest.some((item) => item.path === active);
  return (
    <>
      <nav
        aria-label={t('shell.mainNav')}
        className="fixed inset-x-0 bottom-0 z-30 flex min-h-16 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        {primary.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              to={item.path}
              aria-current={active === item.path ? 'page' : undefined}
              className={cn(
                'relative flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-medium transition-colors',
                active === item.path
                  ? 'text-action before:absolute before:top-0 before:h-[3px] before:w-8 before:rounded-b-full before:bg-[var(--brand-saffron)]'
                  : 'text-ink-muted',
              )}
            >
              <span
                className={cn(
                  'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                  active === item.path && 'bg-action-soft',
                )}
              >
                <Icon aria-hidden className="size-5 shrink-0" />
              </span>
              <span className="max-w-full text-center leading-tight">{t(item.labelKey)}</span>
            </Link>
          );
        })}
        {rest.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded={open}
            className={cn(
              'flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-medium',
              inMore ? 'text-action' : 'text-ink-muted',
            )}
          >
            <Menu aria-hidden className="size-5" />
            {t('nav.more')}
          </button>
        )}
      </nav>
      <Drawer open={open} onOpenChange={setOpen} title={t('nav.more')}>
        <div className="flex flex-col gap-4 p-2">
          {navigationGroups(rest).map((group) => (
            <section key={group.key}>
              <h3 className="px-3 pb-1 text-xs font-semibold text-ink-muted">{t(group.labelKey)}</h3>
              <ul className="flex flex-col">
                {group.entries.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.path}>
                      <Link
                        to={item.path}
                        onClick={() => setOpen(false)}
                        aria-current={active === item.path ? 'page' : undefined}
                        className={cn(
                          'flex min-h-12 items-center gap-3 rounded-[var(--radius-input)] px-3 py-2 text-base',
                          active === item.path ? 'bg-action-soft text-action' : 'text-ink hover:bg-sunken',
                        )}
                      >
                        <Icon aria-hidden className="size-5 shrink-0" />
                        {t(item.labelKey)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </Drawer>
    </>
  );
}
