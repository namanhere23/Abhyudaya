/**
 * Where an entity's detail page lives. Registry phases (P07+) add their paths here; until a page exists the
 * entity is shown without a link rather than a dead one.
 */
export type EntityType = 'athlete' | 'coach' | 'institution' | 'squad';

export const entityRoutes: Partial<Record<EntityType, (id: string) => string>> = {
  athlete: (id) => `/athletes/${id}`,
  coach: (id) => `/coaches/${id}`,
  institution: (id) => `/institutions/${id}`,
  squad: (id) => `/squads/${id}`,
};

export function entityPath(type: EntityType, id: string): string | null {
  return entityRoutes[type]?.(id) ?? null;
}
