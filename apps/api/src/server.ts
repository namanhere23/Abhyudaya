import { join } from 'node:path';
import { createDb, runMigrations } from '@khel/db';
import { buildApp } from './app';
import { loadEnv } from './env';
import { AuditCheckJob } from './jobs/audit-check';
import { Scheduler } from './jobs/scheduler';

const ROOT = join(import.meta.dirname, '..', '..', '..');

async function main() {
  const env = loadEnv();
  const handle = await createDb({
    url: env.DATABASE_URL,
    dataDir: env.DATABASE_URL ? undefined : join(ROOT, env.PGLITE_DIR),
  });
  await runMigrations(handle);
  const app = await buildApp({ db: handle.db, env });
  const {
    config,
    analyticsRunner,
    alerts,
    escalation,
    notifications,
    talentRunner,
    nominations,
    trials,
    coachReviewRunner,
    gamificationRunner,
    reports,
    videos,
    db,
    audit,
  } = app.services;
  const scheduler = new Scheduler(
    handle.db,
    config,
    analyticsRunner,
    { info: (m) => app.log.info(m), error: (err, m) => app.log.error({ err }, m) },
    { engine: alerts, escalation, notifications },
    { runner: talentRunner, nominations, trials },
    coachReviewRunner,
    gamificationRunner,
    reports,
    videos,
    { auditCheck: new AuditCheckJob(db, config, audit, notifications) },
  );
  const shutdown = async () => {
    scheduler.stop();
    await app.close();
    await handle.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  await app.listen({ port: env.PORT, host: env.HOST });
  await scheduler.start();
  app.log.info(
    `Khel Pragati API on :${env.PORT} (${handle.driver}${env.DEMO_MODE ? ', DEMO_MODE' : ''}) — docs at /docs`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
