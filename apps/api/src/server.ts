import { join } from 'node:path';
import { createDb, runMigrations } from '@khel/db';
import { createAdaptersFromEnv, memoryChannels } from './adapters/from-env';
import { buildApp } from './app';
import { loadEnv } from './env';
import { AuditCheckJob } from './jobs/audit-check';
import { GuardianSummaryJob } from './modules/portal/guardian-summary';
import { WearableRetention } from './modules/wearables/retention';
import { Scheduler } from './jobs/scheduler';
import { ConfigService } from './modules/config/service';

const ROOT = join(import.meta.dirname, '..', '..', '..');

async function main() {
  const env = loadEnv();
  const handle = await createDb({
    url: env.DATABASE_URL,
    dataDir: env.DATABASE_URL ? undefined : join(ROOT, env.PGLITE_DIR),
  });
  await runMigrations(handle);
  const channels = createAdaptersFromEnv(env, new ConfigService(handle.db), (m) => console.info(m));
  const app = await buildApp({ db: handle.db, env, adapters: channels });
  const inMemory = memoryChannels(channels);
  if (inMemory.length && env.NODE_ENV === 'production')
    app.log.warn(`${inMemory.join(', ')} kept in memory: nothing is sent. Set the *_PROVIDER variables.`);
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
    matches,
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
    {
      auditCheck: new AuditCheckJob(db, config, audit, notifications),
      wearableRetention: new WearableRetention(db, config),
      guardianSummary: new GuardianSummaryJob(db, config, audit, notifications),
      matchPurge: matches,
    },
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
  if (handle.driver === 'pglite') await analyticsRunner.closeInterruptedRuns();
  await scheduler.start();
  app.log.info(
    `Abhyudaya API on :${env.PORT} (${handle.driver}${env.DEMO_MODE ? ', DEMO_MODE' : ''}) — docs at /docs`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
