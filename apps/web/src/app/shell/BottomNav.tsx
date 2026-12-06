import { useState } from 'react';
import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Menu } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Drawer } from '../../components/ui/overlays';
import type { NavEntry } from './Sidebar';

/** Phone navigation under 768 px: up to 4 primary destinations plus "More" for the rest. */
export function BottomNav({ items, primaryPaths }: { items: NavEntry[]; primaryPaths: string[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const primary = items.filter((i) => primaryPaths.includes(i.path)).slice(0, 4);
  const rest = items.filter((i) => !primary.includes(i));
  const cls = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium',
      isActive ? 'text-action' : 'text-ink-muted',
    );
  return (
    <>
      <nav
        aria-label={t('shell.mainNav')}
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {primary.map((it) => {
          const Icon = it.icon;
          return (
            <NavLink key={it.path} to={it.path} end={it.path === '/'} className={cls}>
              <Icon aria-hidden className="size-6" />
              <span className="max-w-full truncate px-1">{t(it.labelKey)}</span>
            </NavLink>
          );
        })}
        {rest.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-ink-muted"
          >
            <Menu aria-hidden className="size-6" />
            {t('nav.more')}
          </button>
        )}
      </nav>
      <Drawer open={open} onOpenChange={setOpen} title={t('nav.more')}>
        <ul className="flex flex-col p-2">
          {rest.map((it) => {
            const Icon = it.icon;
            return (
              <li key={it.path}>
                <NavLink
                  to={it.path}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex h-12 items-center gap-3 rounded-[var(--radius-input)] px-3 text-base',
                      isActive ? 'bg-action-soft text-action' : 'text-ink hover:bg-sunken',
                    )
                  }
                >
                  <Icon aria-hidden className="size-5" />
                  {t(it.labelKey)}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </Drawer>
    </>
  );
}
