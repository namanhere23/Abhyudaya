import { eq } from 'drizzle-orm';
import { selectionReviewSettings, wearableSettings, sleepSettings, wearableSourcesConfig, wearableRetentionDays } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { ConflictError, NotFoundError, ValidationError } from '../../lib/errors';

export interface ConfigEntry {
  key: string;
  value: unknown;
  category: string;
  description: string | null;
  version: number;
  updatedAt: Date;
}

/**
 * Typed access to `config_settings` (AGENTS.md "no hardcoding"). Values are cached briefly and the
 * cache is dropped on every change; there are no code-level fallbacks — a missing key is an error.
 */
export class ConfigService {
  private cache = new Map<string, ConfigEntry>();
  private loadedAt = 0;

  constructor(
    private readonly db: Db,
    private readonly ttlMs = 30_000,
  ) {}

  /**
   * `ex` lets a caller inside a transaction refresh the cache through that transaction: on PGlite a query
   * on the pool while a transaction holds the only connection waits forever (same rule as PolicyService).
   */
  private async load(ex: DbOrTx = this.db): Promise<Map<string, ConfigEntry>> {
    if (Date.now() - this.loadedAt < this.ttlMs && this.cache.size) return this.cache;
    const rows = await ex.select().from(s.configSettings);
    this.cache = new Map(rows.map((r) => [r.key, r as ConfigEntry]));
    this.loadedAt = Date.now();
    return this.cache;
  }

  invalidate(): void {
    this.loadedAt = 0;
  }

  async get<T>(key: string, ex?: DbOrTx): Promise<T> {
    const entry = (await this.load(ex)).get(key);
    if (!entry) throw new Error(`Missing configuration '${key}'. Load the reference seed (pnpm db:seed).`);
    return entry.value as T;
  }

  async getNumber(key: string, ex?: DbOrTx): Promise<number> {
    const v = await this.get<unknown>(key, ex);
    if (typeof v !== 'number') throw new Error(`Configuration '${key}' must be a number`);
    return v;
  }

  async list(category?: string): Promise<ConfigEntry[]> {
    const all = [...(await this.load()).values()];
    return all.filter((e) => !category || e.category === category).sort((a, b) => a.key.localeCompare(b.key));
  }

  /** Changes a value, bumping its version and recording who/why in `config_changes`. */
  async set(
    key: string,
    value: unknown,
    reason: string,
    changedBy: string | null,
    expectedVersion?: number,
  ): Promise<ConfigEntry> {
    if (!reason.trim()) throw new ValidationError('A reason is required for configuration changes');
    if (key === 'wearables.sources' && !wearableSourcesConfig.safeParse(value).success) throw new ValidationError('Invalid wearable sources');
    if (key === 'wearables.retention_days' && !wearableRetentionDays.safeParse(value).success) throw new ValidationError('Invalid wearable retention period');
    if (key === 'wearables.sleep_comparison' && !sleepSettings.safeParse(value).success) throw new ValidationError('Invalid sleep comparison settings');
    if (key === 'wearables.analysis' && !wearableSettings.safeParse(value).success) throw new ValidationError('Invalid wearable analysis settings');
    if (key === 'selection.stress_test' && !selectionReviewSettings.safeParse(value).success)
      throw new ValidationError('Invalid selection stress-test settings');
    const updated = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(s.configSettings)
        .where(eq(s.configSettings.key, key))
        .for('update');
      if (!current) throw new NotFoundError('Setting');
      if (expectedVersion !== undefined && current.version !== expectedVersion) {
        throw new ConflictError(
          `Setting '${key}' was changed by someone else (now version ${current.version})`,
        );
      }
      if (typeof current.value !== typeof value || Array.isArray(current.value) !== Array.isArray(value)) {
        throw new ValidationError(
          `Setting '${key}' must stay a ${Array.isArray(current.value) ? 'list' : typeof current.value}`,
        );
      }
      await tx
        .insert(s.configChanges)
        .values({ key, oldValue: current.value, newValue: value, reason, changedBy });
      const [row] = await tx
        .update(s.configSettings)
        .set({ value, version: current.version + 1, updatedBy: changedBy, updatedAt: new Date() })
        .where(eq(s.configSettings.key, key))
        .returning();
      return row!;
    });
    this.invalidate();
    return updated as ConfigEntry;
  }

  async history(key: string) {
    return this.db
      .select()
      .from(s.configChanges)
      .where(eq(s.configChanges.key, key))
      .orderBy(s.configChanges.createdAt);
  }
}
