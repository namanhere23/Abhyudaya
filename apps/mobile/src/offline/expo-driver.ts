import * as SQLite from 'expo-sqlite';
import type { SqlDriver, SqlParam } from './sql';

/** expo-sqlite behind the store's driver interface. One connection; the store serialises access. */
export async function openExpoSqlite(name = 'khel-pragati.db'): Promise<SqlDriver> {
  const db = await SQLite.openDatabaseAsync(name);
  await db.execAsync('pragma journal_mode = wal; pragma foreign_keys = off;');
  return {
    exec: (sql) => db.execAsync(sql),
    async run(sql, params: SqlParam[] = []) {
      const r = await db.runAsync(sql, params);
      return { changes: r.changes };
    },
    all: <T>(sql: string, params: SqlParam[] = []) => db.getAllAsync<T>(sql, params),
    async transaction<T>(fn: () => Promise<T>) {
      let out!: T;
      await db.withTransactionAsync(async () => {
        out = await fn();
      });
      return out;
    },
  };
}
