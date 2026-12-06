import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface NavEntry {
  path: string;
  labelKey: string;
  icon: LucideIcon;
  group?: 'work' | 'admin';
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={className}>
      <rect width="64" height="64" rx="14" fill="currentColor" opacity="0.12" />
      <path
        d="M14 46 L26 30 L35 38 L50 18"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="50" cy="18" r="4.5" fill="#F59E0B" />
    </svg>
  );
}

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
  const work = items.filter((i) => i.group !== 'admin');
  const admin = items.filter((i) => i.group === 'admin');
  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col bg-rail text-rail-ink transition-[width] duration-200 md:flex',
        collapsed ? 'w-[var(--rail-width-collapsed)]' : 'w-[var(--rail-width)]',
      )}
    >
      <div
        className={cn(
          'flex h-[var(--topbar-height)] items-center gap-2.5 px-4',
          collapsed && 'justify-center px-0',
        )}
      >
        <BrandMark className="size-8 shrink-0 text-white" />
        {!collapsed && (
          <span className="text-base font-semibold tracking-tight text-white">{t('app.name')}</span>
        )}
      </div>
      <nav
        aria-label={t('shell.mainNav')}
        className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 py-3"
      >
        {work.map((it) => (
          <RailLink key={it.path} item={it} collapsed={collapsed} />
        ))}
        {admin.length > 0 && <div className="mx-2 my-3 h-px bg-white/10" aria-hidden />}
        {admin.map((it) => (
          <RailLink key={it.path} item={it} collapsed={collapsed} />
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

function RailLink({ item, collapsed }: { item: NavEntry; collapsed: boolean }) {
  const { t } = useTranslation();
  const Icon = item.icon;
  const label = t(item.labelKey);
  return (
    <NavLink
      to={item.path}
      end={item.path === '/'}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          'relative flex h-10 items-center gap-3 rounded-[var(--radius-input)] px-3 text-sm font-medium transition-colors duration-150',
          collapsed && 'justify-center px-0',
          isActive
            ? 'bg-[var(--rail-active)] text-white before:absolute before:inset-y-2 before:start-0 before:w-[3px] before:rounded-full before:bg-[#F59E0B]'
            : 'hover:bg-white/5 hover:text-white',
        )
      }
    >
      <Icon aria-hidden className="size-5 shrink-0" />
      {!collapsed && <span className="truncate">{label}</span>}
    </NavLink>
  );
}
