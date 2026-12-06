import { join } from 'node:path';
import { createDb, runMigrations } from '@khel/db';
import { buildApp } from './app';
import { loadEnv } from './env';

const ROOT = join(import.meta.dirname, '..', '..', '..');

async function main() {
  const env = loadEnv();
  const handle = await createDb({
    url: env.DATABASE_URL,
    dataDir: env.DATABASE_URL ? undefined : join(ROOT, env.PGLITE_DIR),
  });
  await runMigrations(handle);
  const app = await buildApp({ db: handle.db, env });
  const shutdown = async () => {
    await app.close();
    await handle.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(
    `Khel Pragati API on :${env.PORT} (${handle.driver}${env.DEMO_MODE ? ', DEMO_MODE' : ''}) — docs at /docs`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
