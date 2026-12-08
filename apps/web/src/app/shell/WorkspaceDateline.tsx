import { useTranslation } from 'react-i18next';
import { CalendarDate } from '../../components/layout/CalendarDate';
import { activeNavigationPath, navigationGroups } from './navigation-presentation';
import type { NavEntry } from './Sidebar';

/** Covers nested feature pages as well as task screens with no measurements of their own. */
export function WorkspaceDateline({ pathname, items }: { pathname: string; items: NavEntry[] }) {
  const { t } = useTranslation();
  const active = activeNavigationPath(pathname, items);
  const group = navigationGroups(items).find(({ entries }) => entries.some((item) => item.path === active));
  // Standalone detail routes have no sidebar destination of their own.
  const detailArea = pathname.startsWith('/squads/')
    ? 'people'
    : pathname.startsWith('/videos/')
      ? 'testing'
      : null;
  const label = group?.labelKey ?? (detailArea ? `webUi.navigation.${detailArea}` : 'app.name');
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line pb-2 text-xs sm:mb-4">
      <span className="flex items-center gap-2 font-semibold text-ink-muted">
        <span aria-hidden className="h-3 w-1 rounded-sm bg-action" />
        {t(label)}
      </span>
      <CalendarDate />
    </div>
  );
}
