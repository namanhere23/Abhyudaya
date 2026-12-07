import { and, asc, eq, getTableColumns, isNull, sql, type Column } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { addDays, checkWeights, isoDate, isoDateSchema, istToday } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { NotFoundError, RuleViolationError, ValidationError } from '../../../lib/errors';
import type { PolicyService } from '../../../policy/service';
import type { AuthUser } from '../../../policy/types';
import {
  ENTITIES,
  fieldsOf,
  MASTER_ENTITIES,
  type EntityDef,
  type FieldSpec,
  type MasterEntity,
} from './entities';

type Values = Record<string, unknown>;
const CAP = 'config.manage';

function zodFor(f: FieldSpec): z.ZodType {
  const base: z.ZodType =
    f.type === 'int'
      ? z.number().int()
      : f.type === 'number'
        ? z.number()
        : f.type === 'bool'
          ? z.boolean()
          : f.type === 'date'
            ? isoDateSchema
            : f.type === 'json'
              ? z.unknown()
              : f.type === 'enum'
                ? z.enum(f.options as [string, ...string[]])
                : f.type === 'ref' || f.type === 'uuid'
                  ? z.uuid()
                  : f.required
                    ? z.string().trim().min(1).max(4000)
                    : z.string().trim().max(4000);
  return f.nullable ? base.nullable() : base;
}

/**
 * Reads and edits master data (FR-ADM-02). Values are checked against the table's own column types, codes
 * stay permanent, JSON documents pass their grammar check, and effective-dated rows are superseded rather
 * than overwritten so past analytics keep the values they used.
 */
export class MasterDataService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async catalogue(user: AuthUser) {
    await this.policy.require(user, CAP);
    return Promise.all(
      MASTER_ENTITIES.map(async (key) => {
        const def = ENTITIES[key];
        const [{ n }] = (await this.db.select({ n: sql<number>`count(*)::int` }).from(def.table)) as [
          { n: number },
        ];
        return { key, rows: n, readOnly: !!def.readOnly, effectiveDated: !!def.effectiveDated };
      }),
    );
  }

  async list(user: AuthUser, key: MasterEntity) {
    await this.policy.require(user, CAP);
    const def = ENTITIES[key];
    const fields = fieldsOf(def);
    const cols = getTableColumns(def.table) as Record<string, Column>;
    const rows = (await this.db
      .select()
      .from(def.table)
      .orderBy(...def.orderBy.map((o) => asc(cols[o]!)))) as Values[];
    const refs: Record<string, { id: string; label: string }[]> = {};
    for (const ref of new Set(fields.flatMap((f) => (f.ref ? [f.ref] : [])))) {
      const rdef = ENTITIES[ref];
      const rcols = getTableColumns(rdef.table) as Record<string, PgColumn>;
      const opts = (await this.db
        .select({ id: rcols.id!, label: rcols[rdef.label]!, code: rcols.code ?? rcols.id! })
        .from(rdef.table)
        .orderBy(asc(rcols[rdef.label]!))) as { id: string; label: string; code: string }[];
      refs[ref] = opts.map((o) => ({
        id: o.id,
        label: o.code === o.id ? o.label : `${o.code} · ${o.label}`,
      }));
    }
    return {
      key,
      fields,
      readOnly: !!def.readOnly,
      effectiveDated: !!def.effectiveDated,
      rows: rows.map((r) => ({ id: r.id as string, ...pick(r, fields) })),
      refs,
    };
  }

  async create(user: AuthUser, key: MasterEntity, values: Values) {
    await this.policy.require(user, CAP);
    const def = this.editable(key);
    const fields = fieldsOf(def);
    const clean = this.check(def, fields, values, 'create');
    if (def.effectiveDated) Object.assign(clean, { validFrom: istToday(this.now()), validTo: null });
    const [row] = (await this.db.insert(def.table).values(clean).returning()) as Values[];
    return { id: row!.id as string, ...pick(row!, fields) };
  }

  /** Returns the row as it was and as it is now (for the change log). */
  async update(user: AuthUser, key: MasterEntity, id: string, values: Values) {
    await this.policy.require(user, CAP);
    const def = this.editable(key);
    const fields = fieldsOf(def);
    const cols = getTableColumns(def.table) as Record<string, Column>;
    return this.db.transaction(async (tx) => {
      const [before] = (await tx.select().from(def.table).where(eq(cols.id!, id))) as Values[];
      if (!before) throw new NotFoundError('Row');
      const changes = this.check(def, fields, values, 'update');
      for (const f of fields)
        if (f.immutable && f.name in changes && changes[f.name] !== before[f.name])
          throw new RuleViolationError('immutable_field', `${f.name} cannot be changed once set`);
      if (def.effectiveDated) {
        if (before.validTo) throw new RuleViolationError('superseded', 'This row has already been replaced');
        const today = istToday(this.now());
        await tx
          .update(def.table)
          .set({ validTo: isoDate(addDays(today, -1)), ...stamp(cols, this.now()) }) // inclusive: ends the day before
          .where(eq(cols.id!, id));
        const { id: _old, createdAt: _c, updatedAt: _u, ...rest } = before;
        const [after] = (await tx
          .insert(def.table)
          .values({ ...rest, ...changes, validFrom: today, validTo: null })
          .returning()) as Values[];
        return { before: pick(before, fields), after: { id: after!.id as string, ...pick(after!, fields) } };
      }
      const bump = 'version' in cols ? { version: sql`${cols.version!} + 1` } : {};
      const [after] = (await tx
        .update(def.table)
        .set({ ...changes, ...bump, ...stamp(cols, this.now()) })
        .where(eq(cols.id!, id))
        .returning()) as Values[];
      return { before: pick(before, fields), after: { id, ...pick(after!, fields) } };
    });
  }

  /**
   * Replaces a metric's test weights for a sport (or all sports) with a new effective-dated set that must
   * sum to 1 (FR-ADM-02, PRD §13). The previous set ends today.
   */
  async setWeights(
    user: AuthUser,
    input: { metricCode: string; sportCode: string | null; weights: { testCode: string; weight: number }[] },
  ) {
    await this.policy.require(user, CAP);
    const check = checkWeights(input.weights.map((w) => w.weight));
    if (!check.ok)
      throw new RuleViolationError(
        'weights_sum',
        `The weights must add up to 1; they add up to ${check.sum}`,
      );
    if (new Set(input.weights.map((w) => w.testCode)).size !== input.weights.length)
      throw new ValidationError('Each test may appear once');
    const m = s.metricTestMappings;
    return this.db.transaction(async (tx) => {
      const [metric] = await tx
        .select({ code: s.metricDefinitions.code })
        .from(s.metricDefinitions)
        .where(eq(s.metricDefinitions.code, input.metricCode));
      if (!metric) throw new NotFoundError('Metric');
      await this.assertTests(
        tx,
        input.weights.map((w) => w.testCode),
      );
      const today = istToday(this.now());
      const same = and(
        eq(m.metricCode, input.metricCode),
        input.sportCode === null ? isNull(m.sportCode) : eq(m.sportCode, input.sportCode),
        isNull(m.validTo),
      );
      const before = await tx.select().from(m).where(same);
      // Validity is inclusive at both ends: the old weights end the day before the new ones begin, so a
      // day never has two sets in force.
      await tx
        .update(m)
        .set({ validTo: isoDate(addDays(today, -1)), updatedAt: this.now() })
        .where(same);
      const after = await tx
        .insert(m)
        .values(
          input.weights.map((w) => ({
            metricCode: input.metricCode,
            sportCode: input.sportCode,
            testCode: w.testCode,
            weight: w.weight,
            validFrom: today,
          })),
        )
        .returning();
      return {
        before: before.map((r) => ({ testCode: r.testCode, weight: r.weight })),
        after: after.map((r) => ({ testCode: r.testCode, weight: r.weight })),
        validFrom: today,
      };
    });
  }

  /* ---------------------------------- helpers ---------------------------------- */

  private editable(key: MasterEntity): EntityDef {
    const def = ENTITIES[key];
    if (def.readOnly)
      throw new RuleViolationError('read_only', 'These rows are edited through their own editor');
    return def;
  }

  private check(def: EntityDef, fields: FieldSpec[], values: Values, mode: 'create' | 'update'): Values {
    const allowed = fields.filter((f) => f.editable);
    const unknown = Object.keys(values).filter((k) => !allowed.some((f) => f.name === k));
    if (unknown.length) throw new ValidationError(`Not editable here: ${unknown.join(', ')}`);
    const shape = Object.fromEntries(
      allowed.map((f) => {
        const t = zodFor(f);
        return [f.name, mode === 'create' && f.required ? t : t.optional()];
      }),
    );
    const parsed = z.object(shape).safeParse(values);
    if (!parsed.success)
      throw new ValidationError(
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      );
    const out = Object.fromEntries(Object.entries(parsed.data).filter(([, v]) => v !== undefined));
    const problems = Object.entries(def.documents ?? {}).flatMap(([name, validate]) =>
      name in out && out[name] !== null ? validate(out[name]) : [],
    );
    if (problems.length) throw new RuleViolationError('invalid_document', problems.join('; '));
    return out;
  }

  private async assertTests(ex: DbOrTx, codes: string[]) {
    const found = await ex
      .select({ code: s.tests.code })
      .from(s.tests)
      .where(
        sql`${s.tests.code} in (${sql.join(
          codes.map((c) => sql`${c}`),
          sql`, `,
        )})`,
      );
    const missing = codes.filter((c) => !found.some((f) => f.code === c));
    if (missing.length) throw new RuleViolationError('unknown_test', `Unknown tests: ${missing.join(', ')}`);
  }
}

function pick(row: Values, fields: FieldSpec[]): Values {
  return Object.fromEntries(fields.map((f) => [f.name, row[f.name] ?? null]));
}

function stamp(cols: Record<string, Column>, now: Date) {
  return 'updatedAt' in cols ? { updatedAt: now } : {};
}
