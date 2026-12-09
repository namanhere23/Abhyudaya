import { Bell } from 'lucide-react';
import type { Role } from '@khel/core';
import type { NavEntry } from './Sidebar';

/** Presentation only: callers must supply capability-filtered routes. */
const GROUPS = {
  overview: ['/', '/dashboard', '/portal', '/notifications'],
  daily: ['/today', '/training', '/alerts', '/training/injuries', '/training/wellness'],
  people: ['/athletes', '/coaches', '/institutions', '/registry/corrections'],
  testing: [
    '/drills',
    '/assessments',
    '/assessments/due',
    '/assessments/verification',
    '/assessments/tests',
    '/competitions',
    '/competitions/verification',
    '/strategy',
    '/match-analysis',
  ],
  development: [
    '/talent',
    '/talent/nominations',
    '/talent/selections',
    '/talent/trials',
    '/coaching',
    '/coaching/me',
    '/coaching/requests',
    '/coaching/survey',
  ],
  insights: ['/achievements', '/reports', '/narratives', '/facilities', '/alerts/what-works'],
  administration: ['/data-quality', '/privacy', '/grievances'],
} as const;

export type NavigationGroup = keyof typeof GROUPS;

export function navigationGroups(items: NavEntry[]) {
  const grouped = Object.fromEntries(Object.keys(GROUPS).map((key) => [key, [] as NavEntry[]])) as Record<
    NavigationGroup,
    NavEntry[]
  >;
  for (const item of items) {
    const group = (Object.entries(GROUPS).find(([, paths]) =>
      (paths as readonly string[]).includes(item.path),
    )?.[0] ?? 'administration') as NavigationGroup;
    grouped[group].push(item);
  }
  return (Object.entries(grouped) as [NavigationGroup, NavEntry[]][])
    .filter(([, entries]) => entries.length > 0)
    .map(([key, entries]) => ({ key, labelKey: `webUi.navigation.${key}`, entries }));
}

/** Notifications is an existing authenticated route, available to every signed-in position. */
export function withNotifications(items: NavEntry[]): NavEntry[] {
  return items.some((i) => i.path === '/notifications')
    ? items
    : [...items, { path: '/notifications', labelKey: 'common.notifications', icon: Bell }];
}

export function primaryNavigation(role: Role | undefined, items: NavEntry[]): string[] {
  const preferred =
    role === 'coach'
      ? ['/today', '/alerts', '/athletes', '/assessments']
      : role === 'athlete' || role === 'guardian'
        ? ['/portal', '/notifications']
        : role === 'test_admin'
          ? ['/assessments', '/assessments/verification', '/athletes']
          : role === 'panel_member'
            ? ['/talent/selections', '/notifications']
            : ['/', '/alerts', '/reports'];
  const paths = preferred.filter((path) => items.some((i) => i.path === path));
  return paths.length ? paths : items.filter((i) => i.path === '/').map((i) => i.path);
}

/** A single closest destination owns a detail page; parent and child links must not both be active. */
export function activeNavigationPath(pathname: string, items: NavEntry[]): string | undefined {
  return items
    .filter((item) => pathname === item.path || (item.path !== '/' && pathname.startsWith(`${item.path}/`)))
    .sort((a, b) => b.path.length - a.path.length)[0]?.path;
}
