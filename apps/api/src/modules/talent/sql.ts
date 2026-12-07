import type { SQL } from 'drizzle-orm';
import type { DbOrTx } from '@khel/db';

/** Rows of a raw query. */
export const rowsOf = async <T>(ex: DbOrTx, q: SQL) =>
  ((await ex.execute(q)) as unknown as { rows: T[] }).rows;

/** Raw queries may return timestamps as text (aggregates in particular); responses always carry Dates. */
export function asDate(v: Date | string): Date;
export function asDate(v: Date | string | null): Date | null;
export function asDate(v: Date | string | null): Date | null {
  return v === null ? null : v instanceof Date ? v : new Date(v);
}

/** DD-MM-YYYY in IST, for notification text. */
export const istDate = (d: Date) =>
  new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10).split('-').reverse().join('-');
