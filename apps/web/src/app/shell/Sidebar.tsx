import { Link, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn';
import { activeNavigationPath, navigationGroups } from './navigation-presentation';
import { BrandLockup } from '../../components/brand/BrandMark';

export interface NavEntry {
  path: string;
  labelKey: string;
  icon: LucideIcon;
  group?: 'work' | 'admin';
}

export { BrandMark } from '../../components/brand/BrandMark';

/** Left navigation rail (desktop and tablet). Labels are always shown unless collapsed, then as tooltips. */
export function Sidebar({
  items,
  collapsed,
  onToggle,
}: {
  items: NavEntry[];
  collapsed: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const activePath = activeNavigationPath(pathname, items);
  const groups = navigationGroups(items);
  return (
    <aside
      className={cn(
        'console-rail sticky top-0 hidden h-dvh shrink-0 flex-col bg-rail text-rail-ink transition-[width] duration-200 md:flex',
        collapsed ? 'w-[var(--rail-width-collapsed)]' : 'w-[var(--rail-width)]',
      )}
    >
      <Link
        to="/"
        aria-label={collapsed ? t('app.name') : undefined}
        className={cn(
          'mx-3 flex min-h-[var(--topbar-height)] shrink-0 items-center border-b border-white/15 px-2',
          collapsed && 'justify-center px-0',
        )}
      >
        <BrandLockup inverse compact={collapsed} />
      </Link>
      <nav
        aria-label={t('shell.mainNav')}
        className="rail-scrollbar flex flex-1 flex-col overflow-y-auto px-3 py-5"
      >
        {groups.map((group, index) => (
          <div key={group.key} className={index ? 'mt-5' : ''}>
            <p
              className={cn(
                'px-3 pb-2 text-xs font-semibold tracking-[0.08em] text-rail-ink/90 uppercase',
                collapsed && 'sr-only',
              )}
            >
              {t(group.labelKey)}
            </p>
            {collapsed && index > 0 && <div className="mx-2 mb-2 h-px bg-white/15" aria-hidden />}
            <ul className="flex flex-col gap-0.5">
              {group.entries.map((item) => (
                <li key={item.path}>
                  <RailLink item={item} active={activePath === item.path} collapsed={collapsed} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <button
        type="button"
        onClick={onToggle}
        aria-label={collapsed ? t('shell.expandNav') : t('shell.collapseNav')}
        title={collapsed ? t('shell.expandNav') : t('shell.collapseNav')}
        className={cn(
          'm-2.5 flex h-10 items-center gap-3 rounded-[var(--radius-input)] px-3 text-sm hover:bg-white/10',
          collapsed && 'justify-center px-0',
        )}
      >
        {collapsed ? (
          <PanelLeftOpen aria-hidden className="size-5" />
        ) : (
          <PanelLeftClose aria-hidden className="size-5" />
        )}
        {!collapsed && t('shell.collapseNav')}
      </button>
    </aside>
  );
}

function RailLink({ item, collapsed, active }: { item: NavEntry; collapsed: boolean; active: boolean }) {
  const { t } = useTranslation();
  const Icon = item.icon;
  const label = t(item.labelKey);
  return (
    <Link
      to={item.path}
      aria-current={active ? 'page' : undefined}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={cn(
        'relative flex min-h-11 items-center gap-3 rounded-[var(--radius-input)] px-3 py-2 text-sm font-medium transition-colors duration-150',
        collapsed && 'justify-center px-0',
        active
          ? 'bg-[var(--rail-active)] font-semibold text-white before:absolute before:inset-y-3 before:start-0 before:w-[3px] before:rounded-e-full before:bg-[var(--brand-saffron)]'
          : 'hover:bg-white/[0.04] hover:text-white',
      )}
    >
      <Icon
        aria-hidden
        strokeWidth={active ? 2.25 : 1.75}
        className={cn('size-[18px] shrink-0 transition-colors', active ? 'text-white' : 'text-rail-ink/80')}
      />
      {!collapsed && <span className="min-w-0 leading-snug">{label}</span>}
    </Link>
  );
}
