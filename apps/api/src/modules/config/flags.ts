import { and, asc, eq } from 'drizzle-orm';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { NotFoundError, ValidationError } from '../../lib/errors';
import type { ConfigService } from './service';

const PREFIX = 'feature.';

/**
 * Feature flags per institution (FR-ADM-06). The default is the `feature.<key>` setting; an institution may
 * override it (video measurement at pilot sites, for instance). Every change is logged with its reason in
 * the same change log as other settings.
 */
export class FeatureFlags {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
  ) {}

  async enabled(key: string, institutionId: string | null, ex: DbOrTx = this.db): Promise<boolean> {
    return (await this.override(key, institutionId, ex)) ?? this.config.get<boolean>(`${PREFIX}${key}`, ex);
  }

  async override(key: string, institutionId: string | null, ex: DbOrTx = this.db): Promise<boolean | null> {
    if (!institutionId) return null;
    const [o] = await ex
      .select({ value: s.institutionFlags.value })
      .from(s.institutionFlags)
      .where(and(eq(s.institutionFlags.institutionId, institutionId), eq(s.institutionFlags.key, key)));
    return o ? o.value === true : null;
  }

  async list() {
    const defaults = (await this.config.list('features')).filter((e) => typeof e.value === 'boolean');
    const overrides = await this.db
      .select({
        key: s.institutionFlags.key,
        institutionId: s.institutionFlags.institutionId,
        institutionName: s.institutions.name,
        institutionNameHi: s.institutions.nameHi,
        value: s.institutionFlags.value,
        updatedAt: s.institutionFlags.updatedAt,
      })
      .from(s.institutionFlags)
      .innerJoin(s.institutions, eq(s.institutions.id, s.institutionFlags.institutionId))
      .orderBy(asc(s.institutions.name));
    return defaults.map((d) => {
      const key = d.key.slice(PREFIX.length);
      return {
        key,
        default: d.value as boolean,
        description: d.description,
        overrides: overrides
          .filter((o) => o.key === key)
          .map(({ key: _k, value, ...o }) => ({ ...o, value: value === true })),
      };
    });
  }

  /** Sets an institution's value, or clears it back to the default with `null`. */
  async set(key: string, institutionId: string, value: boolean | null, reason: string, changedBy: string) {
    if (!reason.trim()) throw new ValidationError('A reason is required');
    const known = (await this.config.list('features')).some(
      (e) => e.key === `${PREFIX}${key}` && typeof e.value === 'boolean',
    );
    if (!known) throw new NotFoundError('Feature');
    return this.db.transaction(async (tx) => {
      const [inst] = await tx
        .select({ id: s.institutions.id })
        .from(s.institutions)
        .where(eq(s.institutions.id, institutionId));
      if (!inst) throw new NotFoundError('Institution');
      const where = and(eq(s.institutionFlags.institutionId, institutionId), eq(s.institutionFlags.key, key));
      const [old] = await tx
        .select({ value: s.institutionFlags.value })
        .from(s.institutionFlags)
        .where(where);
      if (value === null) await tx.delete(s.institutionFlags).where(where);
      else if (old) await tx.update(s.institutionFlags).set({ value, updatedAt: new Date() }).where(where);
      else await tx.insert(s.institutionFlags).values({ institutionId, key, value });
      await tx.insert(s.configChanges).values({
        key: `${PREFIX}${key}@${institutionId}`,
        oldValue: old?.value ?? null,
        newValue: value,
        reason,
        changedBy,
      });
      return { key, institutionId, value, effective: value ?? (await this.enabled(key, null, tx)) };
    });
  }
}
