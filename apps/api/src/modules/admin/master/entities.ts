import { getTableColumns, type Column } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { SEXES, validateCondition, validateCriteria } from '@khel/core';
import { schema as s } from '@khel/db';

/**
 * The master data the admin console edits (FR-ADM-02). Field definitions are read from the table itself;
 * an entry only adds what the schema cannot say: which codes are permanent, which ids point at other
 * master data, fixed option lists and document checks. Alert rules and test definitions have their own
 * editors (versioned), and metric weights are edited as a set that must sum to 1.
 */
export interface EntityDef {
  table: PgTable;
  /** Set on create, never changed (codes are permanent identifiers). */
  immutable?: string[];
  refs?: Record<string, MasterEntity>;
  options?: Record<string, readonly string[]>;
  /** Columns shown but never edited here. */
  readOnlyFields?: string[];
  hidden?: string[];
  /** Problems with a JSON document field; empty when valid. */
  documents?: Record<string, (v: unknown) => string[]>;
  /** An edit closes the current row (valid_to = today) and starts a new one (valid_from = today). */
  effectiveDated?: boolean;
  /** No row edits here (edited through a dedicated editor). */
  readOnly?: boolean;
  /** The column used to name a row in pick lists. */
  label: string;
  orderBy: string[];
}

export const MASTER_ENTITIES = [
  'sports',
  'sport_events',
  'batteries',
  'metric_definitions',
  'metric_test_mappings',
  'benchmarks',
  'records',
  'badge_definitions',
  'level_definitions',
  'leaderboard_definitions',
  'focus_area_rules',
  'reason_codes',
] as const;
export type MasterEntity = (typeof MASTER_ENTITIES)[number];

const SUBJECTS = ['athlete', 'coach'] as const;

export const ENTITIES: Record<MasterEntity, EntityDef> = {
  sports: { table: s.sports, immutable: ['code'], label: 'name', orderBy: ['name'] },
  sport_events: {
    table: s.sportEvents,
    immutable: ['code', 'sportId'],
    refs: { sportId: 'sports' },
    options: { direction: ['higher', 'lower'] },
    label: 'name',
    orderBy: ['sportId', 'code'],
  },
  batteries: {
    table: s.batteries,
    immutable: ['code'],
    refs: { sportId: 'sports' },
    options: { sex: SEXES },
    label: 'nameEn',
    orderBy: ['code'],
  },
  metric_definitions: {
    table: s.metricDefinitions,
    immutable: ['code'],
    readOnlyFields: ['formula'],
    label: 'nameEn',
    orderBy: ['displayOrder'],
  },
  metric_test_mappings: {
    table: s.metricTestMappings,
    readOnly: true,
    label: 'testCode',
    orderBy: ['metricCode', 'sportCode', 'testCode'],
  },
  benchmarks: {
    table: s.benchmarks,
    refs: { sportId: 'sports', eventId: 'sport_events' },
    options: { sex: SEXES },
    readOnlyFields: ['validFrom', 'validTo'],
    effectiveDated: true,
    label: 'level',
    orderBy: ['testCode', 'ageCategory', 'sex', 'levelOrder'],
  },
  records: {
    table: s.records,
    refs: { sportId: 'sports', eventId: 'sport_events' },
    options: { sex: SEXES, scopeLevel: ['institution', 'district', 'state', 'national'] },
    hidden: ['holderAthleteId', 'scopeId'],
    label: 'testCode',
    orderBy: ['testCode', 'ageCategory', 'sex', 'scopeLevel'],
  },
  badge_definitions: {
    table: s.badgeDefinitions,
    immutable: ['code'],
    options: {
      subjectType: SUBJECTS,
      tier: ['bronze', 'silver', 'gold', 'platinum'],
      repeatable: ['once', 'per_season', 'per_cycle'],
    },
    documents: { criteria: validateCriteria },
    label: 'nameEn',
    orderBy: ['subjectType', 'sortOrder'],
  },
  level_definitions: {
    table: s.levelDefinitions,
    immutable: ['subjectType', 'level'],
    options: { subjectType: SUBJECTS },
    label: 'nameEn',
    orderBy: ['subjectType', 'level'],
  },
  leaderboard_definitions: {
    table: s.leaderboardDefinitions,
    immutable: ['code'],
    options: { subjectType: SUBJECTS },
    label: 'nameEn',
    orderBy: ['subjectType', 'sortOrder'],
  },
  focus_area_rules: {
    table: s.focusAreaRules,
    immutable: ['code'],
    documents: { condition: (v) => validateCondition(v) },
    label: 'focusEn',
    orderBy: ['sportCode', 'code'],
  },
  reason_codes: {
    table: s.reasonCodes,
    immutable: ['category', 'code'],
    label: 'labelEn',
    orderBy: ['category', 'sortOrder'],
  },
};

/** Bookkeeping columns: never shown in the editor. */
const SYSTEM = new Set(['id', 'createdAt', 'updatedAt', 'deletedAt', 'serverSeq', 'isDemo', 'version']);

export type FieldType = 'text' | 'int' | 'number' | 'bool' | 'date' | 'json' | 'enum' | 'ref' | 'uuid';

export interface FieldSpec {
  name: string;
  type: FieldType;
  required: boolean;
  nullable: boolean;
  editable: boolean;
  immutable: boolean;
  options?: readonly string[];
  ref?: MasterEntity;
}

function typeOf(col: Column): FieldType {
  switch (col.columnType) {
    case 'PgInteger':
    case 'PgSmallInt':
    case 'PgBigInt53':
      return 'int';
    case 'PgDoublePrecision':
    case 'PgReal':
    case 'PgNumeric':
      return 'number';
    case 'PgBoolean':
      return 'bool';
    case 'PgDateString':
    case 'PgDate':
      return 'date';
    case 'PgJsonb':
    case 'PgJson':
      return 'json';
    case 'PgUUID':
      return 'uuid';
    default:
      return 'text';
  }
}

export function fieldsOf(def: EntityDef): FieldSpec[] {
  return Object.entries(getTableColumns(def.table))
    .filter(([name]) => !SYSTEM.has(name) && !def.hidden?.includes(name))
    .map(([name, col]) => {
      const c = col as Column;
      const ref = def.refs?.[name];
      const options = def.options?.[name];
      const immutable = def.immutable?.includes(name) ?? false;
      const editable = !def.readOnly && !def.readOnlyFields?.includes(name);
      return {
        name,
        type: ref ? 'ref' : options ? 'enum' : typeOf(c),
        required: editable && c.notNull && !c.hasDefault,
        nullable: !c.notNull,
        editable,
        immutable,
        ...(options ? { options } : {}),
        ...(ref ? { ref } : {}),
      };
    });
}
