import type { Role, ScopeLevel } from '@khel/core';

/** The signed-in principal: a user acting through one position (PRD FR-ADM-01). */
export interface AuthUser {
  userId: string;
  positionId: string;
  role: Role;
  scopeLevel: ScopeLevel;
  scopeId: string | null;
  deviceId: string | null;
  demo: boolean;
}

/**
 * Grant rules from the permission matrix (PRD §20.3). Relationship rules (own/self) are evaluated against
 * assignments; positional rules allow the position's scope node, never more than the rule's level.
 */
export type GrantRule =
  'own' | 'own_only' | 'self' | 'inst' | 'dist' | 'div' | 'state' | 'read_only' | 'approve' | 'edit';

/** Special route permissions besides capabilities. */
export const PUBLIC = 'public';
export const AUTHENTICATED = 'authenticated';

const LEVEL_RANK: Record<ScopeLevel, number> = {
  self: 0,
  squad: 1,
  institution: 2,
  district: 3,
  division: 4,
  state: 5,
};

/** Widest scope level a positional rule may reach. */
export const RULE_MAX_LEVEL: Partial<Record<GrantRule, ScopeLevel>> = {
  inst: 'institution',
  dist: 'district',
  div: 'division',
  state: 'state',
  read_only: 'state',
  approve: 'state',
  edit: 'state',
};

export const levelRank = (l: ScopeLevel): number => LEVEL_RANK[l];

export const isRelationshipRule = (rule: string): boolean =>
  rule === 'own' || rule === 'own_only' || rule === 'self';

/** Roles may only hold positions at these levels (security vocabulary, not business data). */
export const ROLE_SCOPE_LEVELS: Record<Role, ScopeLevel[]> = {
  coach: ['institution', 'squad'],
  test_admin: ['institution'],
  institution_head: ['institution'],
  medical_staff: ['institution'],
  district_officer: ['district'],
  division_officer: ['division'],
  directorate: ['state'],
  sports_scientist: ['state'],
  mis_admin: ['state'],
  auditor: ['state'],
  panel_member: ['state', 'division', 'district'],
  athlete: ['self'],
  guardian: ['self'],
};
