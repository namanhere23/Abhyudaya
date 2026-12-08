import type { Role } from '@khel/core';

type Can = (capability: string) => string | undefined;
export type HomeMode =
  'coach' | 'family' | 'official' | 'administration' | 'testing' | 'selection' | 'general';

export function homeMode(role: Role, can: Can): HomeMode {
  if ((role === 'guardian' || role === 'athlete') && can('portal.view')) return 'family';
  if (role === 'coach' && can('training.record')) return 'coach';
  if (role === 'test_admin' && can('results.view')) return 'testing';
  if (role === 'panel_member' && (can('selection.panel') || can('selection.manage'))) return 'selection';
  if (role === 'mis_admin') return 'administration';
  if (can('dashboards.view')) return 'official';
  return 'general';
}

/** Task ordering only; route capabilities still decide which shortcuts are visible. */
export const HOME_ACTIONS: Record<HomeMode, string[]> = {
  coach: ['/drills', '/assessments/due', '/alerts', '/athletes'],
  family: ['/portal', '/notifications'],
  official: [
    '/alerts',
    '/data-quality',
    '/registry/corrections',
    '/reports',
    '/talent/selections',
    '/facilities',
  ],
  administration: [
    '/data-quality',
    '/admin/users',
    '/admin/master-data',
    '/admin/audit',
    '/privacy',
    '/grievances',
  ],
  testing: ['/assessments', '/assessments/verification', '/assessments/tests', '/athletes'],
  selection: ['/talent/selections', '/talent/nominations'],
  general: ['/dashboard', '/today', '/portal', '/assessments', '/talent/selections', '/notifications'],
};
