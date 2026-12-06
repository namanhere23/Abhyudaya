import { createDb, type DbHandle } from './client';
import { runMigrations } from './migrate';
import { seedReference } from './seed/reference';
import { seedDemo, type DemoOptions } from './seed/demo/generate';

export interface TestDbOptions {
  /** Load reference data (sports, tests, config …). Default true. */
  reference?: boolean;
  /** Also load a small demo dataset. */
  demo?: boolean | DemoOptions;
}

const templates = new Map<string, Promise<Blob>>();

async function buildTemplate(opts: TestDbOptions): Promise<Blob> {
  const handle = await createDb();
  await runMigrations(handle);
  if (opts.reference !== false) await seedReference(handle.db);
  if (opts.demo) {
    const demoOpts = typeof opts.demo === 'object' ? opts.demo : {};
    await seedDemo(handle.db, { scale: 0.15, attendanceWeeks: 4, today: '2026-12-01', ...demoOpts });
  }
  const blob = await handle.pglite!.dumpDataDir('none');
  await handle.close();
  return blob;
}

/**
 * A fresh, migrated in-memory Postgres (PGlite) per call. The first call per option set builds a template
 * snapshot; later calls restore it in milliseconds, so every test gets an isolated database.
 */
export async function createTestDb(opts: TestDbOptions = {}): Promise<DbHandle> {
  const key = JSON.stringify(opts);
  if (!templates.has(key)) templates.set(key, buildTemplate(opts));
  return createDb({ loadDataDir: await templates.get(key)! });
}
