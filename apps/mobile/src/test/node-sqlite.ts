import { DatabaseSync } from 'node:sqlite';
import type { SqlDriver, SqlParam } from '../offline/sql';

/** Node's built-in SQLite behind the app's driver interface, so tests run the app's real SQL. */
export function nodeSqlite(): SqlDriver & { close(): void } {
  const db = new DatabaseSync(':memory:');
  return {
    async exec(sql) {
      db.exec(sql);
    },
    async run(sql, params: SqlParam[] = []) {
      const r = db.prepare(sql).run(...params);
      return { changes: Number(r.changes) };
    },
    async all<T>(sql: string, params: SqlParam[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
    async transaction<T>(fn: () => Promise<T>) {
      db.exec('begin');
      try {
        const out = await fn();
        db.exec('commit');
        return out;
      } catch (err) {
        db.exec('rollback');
        throw err;
      }
    },
    close: () => db.close(),
  };
}
