import { sql, type SQL } from 'drizzle-orm';
import type { DbOrTx } from '@khel/db';
import { NotFoundError } from '../../lib/errors';
import { rowsOf } from '../talent/sql';

export const NODE_LEVELS = ['state', 'division', 'district', 'institution', 'squad'] as const;
export type NodeLevel = (typeof NODE_LEVELS)[number];

export interface NodeRef {
  level: NodeLevel;
  id: string | null;
  name: string;
  nameHi: string | null;
}

/** The level below each level on a dashboard; a squad's children are its athletes. */
export const CHILD_LEVEL: Record<NodeLevel, NodeLevel | 'athlete'> = {
  state: 'division',
  division: 'district',
  district: 'institution',
  institution: 'squad',
  squad: 'athlete',
};

/** Where an institution or squad sits: used to roll rows up to any level. */
export interface Place {
  squadId: string | null;
  institutionId: string;
  districtId: string;
  divisionId: string;
}

/** The node's own id for a place at the node's level (or null for the state). */
export const keyAt = (
  level: NodeLevel | 'athlete',
  p: Place & { athleteId?: string | null },
): string | null =>
  level === 'state'
    ? null
    : level === 'division'
      ? p.divisionId
      : level === 'district'
        ? p.districtId
        : level === 'institution'
          ? p.institutionId
          : level === 'squad'
            ? p.squadId
            : (p.athleteId ?? null);

/** Whether a place lies inside a node. */
export const inNode = (node: { level: NodeLevel; id: string | null }, p: Place): boolean =>
  node.level === 'state' || keyAt(node.level, p) === node.id;

/** SQL condition on institutions `i` and enrolments `e` (or squads) for "inside the node". */
export function nodeCondition(
  node: { level: NodeLevel; id: string | null },
  squadCol: SQL = sql`e.squad_id`,
): SQL {
  switch (node.level) {
    case 'state':
      return sql`true`;
    case 'division':
      return sql`i.district_id in (select id from districts where division_id = ${node.id})`;
    case 'district':
      return sql`i.district_id = ${node.id}`;
    case 'institution':
      return sql`i.id = ${node.id}`;
    case 'squad':
      return sql`${squadCol} = ${node.id}`;
  }
}

/** The node's name, and its ancestors from the state down (for breadcrumbs). */
export async function describeNode(
  ex: DbOrTx,
  level: NodeLevel,
  id: string | null,
  stateName: { en: string; hi: string },
) {
  const state: NodeRef = { level: 'state', id: null, name: stateName.en, nameHi: stateName.hi };
  if (level === 'state') return { node: state, path: [state] };
  type Row = {
    divisionId: string;
    division: string;
    divisionHi: string | null;
    districtId: string | null;
    district: string | null;
    districtHi: string | null;
    institutionId: string | null;
    institution: string | null;
    institutionHi: string | null;
    squadId: string | null;
    squad: string | null;
  };
  const q: Record<Exclude<NodeLevel, 'state'>, SQL> = {
    division: sql`select v.id "divisionId", v.name division, v.name_hi "divisionHi", null "districtId", null district,
        null "districtHi", null "institutionId", null institution, null "institutionHi", null "squadId", null squad
      from divisions v where v.id = ${id}`,
    district: sql`select v.id "divisionId", v.name division, v.name_hi "divisionHi", d.id "districtId", d.name district,
        d.name_hi "districtHi", null "institutionId", null institution, null "institutionHi", null "squadId", null squad
      from districts d join divisions v on v.id = d.division_id where d.id = ${id}`,
    institution: sql`select v.id "divisionId", v.name division, v.name_hi "divisionHi", d.id "districtId", d.name district,
        d.name_hi "districtHi", i.id "institutionId", i.name institution, i.name_hi "institutionHi", null "squadId", null squad
      from institutions i join districts d on d.id = i.district_id join divisions v on v.id = d.division_id
      where i.id = ${id}`,
    squad: sql`select v.id "divisionId", v.name division, v.name_hi "divisionHi", d.id "districtId", d.name district,
        d.name_hi "districtHi", i.id "institutionId", i.name institution, i.name_hi "institutionHi", q.id "squadId", q.name squad
      from squads q join institutions i on i.id = q.institution_id join districts d on d.id = i.district_id
      join divisions v on v.id = d.division_id where q.id = ${id} and q.deleted_at is null`,
  };
  const [r] = await rowsOf<Row>(ex, q[level]);
  if (!r) throw new NotFoundError('Dashboard scope');
  const path: NodeRef[] = [
    state,
    { level: 'division', id: r.divisionId, name: r.division, nameHi: r.divisionHi },
  ];
  if (r.districtId)
    path.push({ level: 'district', id: r.districtId, name: r.district!, nameHi: r.districtHi });
  if (r.institutionId)
    path.push({ level: 'institution', id: r.institutionId, name: r.institution!, nameHi: r.institutionHi });
  if (r.squadId) path.push({ level: 'squad', id: r.squadId, name: r.squad!, nameHi: null });
  return { node: path[path.length - 1]!, path };
}
