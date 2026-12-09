import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { expect, it } from 'vitest';
import { createDb } from './client';
import { MIGRATIONS_DIR, runMigrations } from './migrate';
import * as s from './schema';

// Reproduce the migration ledger written by the original Drizzle runner on each branch.
it.each(['strategy', 'selection', 'wearable', 'match', 'camera'])(
  'upgrades an existing %s database without replaying its DDL',
  async (branch) => {
    const handle = await createDb();
    const folder = mkdtempSync(join(tmpdir(), 'khel-branch-migrations-'));
    try {
      const journal = JSON.parse(readFileSync(join(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf8')) as {
        version: string;
        dialect: string;
        entries: { idx: number; tag: string; when: number }[];
      };
      const entries = journal.entries.filter((e) => {
        if (branch === 'wearable') return e.idx <= 20;
        if (branch === 'match') return e.idx <= 15 || e.tag.endsWith('_match_analysis');
        if (branch === 'camera') return e.idx <= 15 || e.idx >= 22;
        return e.idx <= 6 || (e.idx <= 15 && e.tag.includes('_strategy_') === (branch === 'strategy'));
      });
      if (branch === 'match') {
        const released = entries.at(-1)!;
        expect(released.when).toBe(1796767224395);
      }
      mkdirSync(join(folder, 'meta'));
      writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries }));
      for (const { tag } of entries) cpSync(join(MIGRATIONS_DIR, tag + '.sql'), join(folder, tag + '.sql'));
      await migrate(drizzle(handle.pglite!), { migrationsFolder: folder });
      await handle.db
        .insert(s.configSettings)
        .values({ key: 'upgrade.probe', value: branch, category: 'test' });
      await runMigrations(handle);
      await runMigrations(handle);
      const history = await handle.db
        .select({ stamp: sql<string>`created_at` })
        .from(sql`drizzle.__drizzle_migrations`)
        .orderBy(sql`created_at`);
      expect(history.map((r) => Number(r.stamp))).toEqual(journal.entries.map((e) => e.when).sort((a, b) => a - b));
      expect(await handle.db.select({ value: s.configSettings.value }).from(s.configSettings)).toEqual([
        { value: branch },
      ]);
      await handle.db.select().from(s.strategyRuns).limit(1);
      await handle.db.select().from(s.selectionEvents).limit(1);
      await handle.db.select().from(s.selectionReviewRuns).limit(1);
      await handle.db.select().from(s.pushUpExperiments).limit(1);
      await handle.db.select().from(s.wearableReadings).limit(1);
      await handle.db.select().from(s.matchAnalyses).limit(1);
      await handle.db.select().from(s.cameraDrills).limit(1);
      await handle.db.select().from(s.athleteHandovers).limit(1);
    } finally {
      await handle.close();
      rmSync(folder, { recursive: true, force: true });
    }
  },
);
