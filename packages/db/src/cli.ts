/* Database command line: migrate | seed-reference | seed-demo | reset-demo */
import { join } from 'node:path';
import { createDb } from './client';
import { runMigrations } from './migrate';
import { seedReference } from './seed/reference';
import { ensureDemo, seedDemo } from './seed/demo/generate';
import { seedTrackerProfiles } from './seed/demo/tracker';
import { seedRoadmapProgram } from './seed/demo/roadmap';
import { prepareRecordingAthlete } from './seed/demo/recording';
import { hasDemoData, resetDemo } from './seed/reset';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const url = process.env.DATABASE_URL || undefined;
const dataDir = url ? undefined : join(ROOT, process.env.PGLITE_DIR || '.data/pglite');

async function main() {
  const cmd = process.argv[2];
  if (
    cmd === 'prepare-recording-demo' &&
    (url || !/^\.data\/phase25-(?:filming|qa(?:-[a-zA-Z0-9]{6})?)$/.test(process.env.PGLITE_DIR ?? ''))
  ) {
    throw new Error('Use a dedicated local recording database.');
  }
  const handle = await createDb({ url, dataDir });
  const started = Date.now();
  try {
    switch (cmd) {
      case 'prepare-recording-demo':
        await runMigrations(handle);
        await seedReference(handle.db);
        if (!(await hasDemoData(handle.db))) await seedDemo(handle.db);
        await prepareRecordingAthlete(handle.db);
        break;
      case 'migrate':
        await runMigrations(handle);
        console.log('✔ migrations applied');
        break;
      case 'seed-reference':
        await runMigrations(handle);
        console.log('✔ reference data', await seedReference(handle.db));
        break;
      case 'seed-tracker-demo':
        console.log(await seedTrackerProfiles(handle.db));
        break;
      case 'seed-roadmap-demo':
        await seedRoadmapProgram(handle.db);
        break;
      case 'seed-demo': {
        await runMigrations(handle);
        await seedReference(handle.db);
        const scale = Number(process.env.DEMO_SCALE ?? 1);
        const stats = await ensureDemo(handle.db, { scale });
        if (stats === null) {
          console.log('✔ kept existing demo records', await seedTrackerProfiles(handle.db));
        } else console.log('✔ demo data', stats);
        break;
      }
      case 'reset-demo': {
        console.log('✔ removed', await resetDemo(handle.db));
        const scale = Number(process.env.DEMO_SCALE ?? 1);
        console.log('✔ demo data', await seedDemo(handle.db, { scale }));
        break;
      }
      default:
        console.error('usage: cli.ts migrate | seed-reference | seed-demo | seed-roadmap-demo | seed-tracker-demo | reset-demo');
        process.exitCode = 1;
    }
  } finally {
    await handle.close();
    console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)} s (${handle.driver})`);
  }
}

void main();
