import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { sql } from 'drizzle-orm';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator';
import type { DbHandle } from './client';

export const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

export async function runMigrations(handle: DbHandle): Promise<void> {
  const cfg = { migrationsFolder: MIGRATIONS_DIR };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (handle.driver === 'pglite') await migratePglite(handle.db as any, cfg);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  else await migratePg(handle.db as any, cfg);
  await ensureSyncTriggers(handle);
}

/**
 * Every table with a `server_seq` column gets a trigger that stamps a global monotonic sequence on
 * insert/update (ADR-0002 pull cursor). Idempotent; runs after every migration so new tables are covered.
 */
export async function ensureSyncTriggers(handle: DbHandle): Promise<void> {
  await handle.db.execute(sql`CREATE SEQUENCE IF NOT EXISTS sync_seq`);
  await handle.db.execute(sql`
    CREATE OR REPLACE FUNCTION set_server_seq() RETURNS trigger AS $$
    BEGIN
      NEW.server_seq := nextval('sync_seq');
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql`);
  await handle.db.execute(sql`
    DO $$
    DECLARE t text;
    BEGIN
      FOR t IN
        SELECT c.table_name FROM information_schema.columns c
        WHERE c.column_name = 'server_seq' AND c.table_schema = 'public'
      LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_server_seq', t);
        EXECUTE format(
          'CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_server_seq()',
          t || '_server_seq', t);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (server_seq)', t || '_server_seq_idx', t);
      END LOOP;
    END $$`);
}
