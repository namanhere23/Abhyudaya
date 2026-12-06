/**
 * Route and navigation registry (AGENTS.md §5: append-only registration point). Feature phases add one
 * entry per page; navigation is filtered by the active position's capabilities, so a role never sees a
 * link it cannot open.
 */
import { lazy, type ReactNode } from 'react';
import { House, Palette, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { HomePage } from './pages/HomePage';

// Pages load on demand so the first screen stays small on low-end phones (charts and tables are heavy).
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const DesignSystemPage = lazy(() =>
  import('./pages/DesignSystemPage').then((m) => ({ default: m.DesignSystemPage })),
);

export interface FeatureRoute {
  path: string;
  element: ReactNode;
  /** The page opens if the position holds any of these capabilities (none = any signed-in user). */
  anyOf?: string[];
  /** Only in demo mode (design-system gallery, presenter aids). */
  demoOnly?: boolean;
  nav?: {
    labelKey: string;
    icon: LucideIcon;
    /** Lower sorts first. Items marked `primary` fill the phone bottom bar (max 4). */
    order: number;
    primary?: boolean;
    group?: 'work' | 'admin';
  };
}

export const featureRoutes: FeatureRoute[] = [
  { path: '/', element: <HomePage />, nav: { labelKey: 'nav.home', icon: House, order: 0, primary: true } },
  {
    path: '/admin/settings',
    element: <SettingsPage />,
    anyOf: ['config.manage'],
    nav: { labelKey: 'nav2.settings', icon: SlidersHorizontal, order: 900, group: 'admin' },
  },
  {
    path: '/design-system',
    element: <DesignSystemPage />,
    demoOnly: true,
    nav: { labelKey: 'nav2.uiKit', icon: Palette, order: 990, group: 'admin' },
  },
];

export function canOpen(
  route: FeatureRoute,
  can: (cap: string) => string | undefined,
  demo: boolean,
): boolean {
  if (route.demoOnly && !demo) return false;
  return !route.anyOf?.length || route.anyOf.some((c) => can(c) !== undefined);
}

export function navFor(can: (cap: string) => string | undefined, demo: boolean) {
  return featureRoutes
    .filter((r) => r.nav && canOpen(r, can, demo))
    .sort((a, b) => a.nav!.order - b.nav!.order)
    .map((r) => ({ path: r.path, ...r.nav! }));
}
