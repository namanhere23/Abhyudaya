/* Restore a full export into a clean instance (FR-INT-06): pnpm db:restore <export.zip> */
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { createDb, runMigrations } from '@khel/db';
import { restoreFullExport } from '../modules/admin/full-restore';

const ROOT = join(import.meta.dirname, '..', '..', '..', '..');

async function main() {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: pnpm db:restore <khel-pragati-export.zip>');
    process.exitCode = 1;
    return;
  }
  const url = process.env.DATABASE_URL || undefined;
  const handle = await createDb({
    url,
    dataDir: url ? undefined : join(ROOT, process.env.PGLITE_DIR || '.data/pglite'),
  });
  const started = Date.now();
  try {
    await runMigrations(handle);
    const bytes = await readFile(isAbsolute(file) ? file : join(process.env.INIT_CWD ?? process.cwd(), file));
    const out = await restoreFullExport(handle.db, bytes);
    console.log(`✔ restored ${out.rows} rows in ${out.tables} tables`);
    console.log('  Officials set a new password and devices sign in again: secrets are never exported.');
  } catch (err) {
    console.error(`✘ ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  } finally {
    await handle.close();
    console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s (${handle.driver})`);
  }
}

void main();
