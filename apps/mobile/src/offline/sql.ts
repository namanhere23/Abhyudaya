/** Values SQLite accepts as bound parameters. */
export type SqlParam = string | number | null;

/**
 * The few SQLite operations the offline store needs. The app uses expo-sqlite (`expo-driver.ts`); tests use
 * Node's built-in SQLite with the same SQL, so the store is tested against a real database.
 */
export interface SqlDriver {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  /** Runs `fn` in one transaction; callers are already serialised by the store. */
  transaction<T>(fn: () => Promise<T>): Promise<T>;
}

/** Serialises async work: SQLite has one writer, and a sync page must not interleave with a UI write. */
export class Mutex {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.tail.then(fn, fn);
    this.tail = next.catch(() => undefined);
    return next;
  }
}
