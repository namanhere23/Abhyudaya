import JSZip from 'jszip';
import { privateWearableTables } from '../wearables/privacy';
import { getTableColumns, getTableName, is, sql, type SQL } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { parseCsv } from '@khel/core';
import { schema, type Db, type DbOrTx } from '@khel/db';

interface ManifestTable {
  name: string;
  file: string;
  rows: number;
  columns: { name: string; type: string; nullable: boolean }[];
}
interface Manifest {
  format: string;
  version: number;
  tables: ManifestTable[];
  sequences?: Record<string, number>;
}

export interface RestoreSummary {
  tables: number;
  rows: number;
}

export class RestoreError extends Error {
  constructor(
    readonly code: 'bad_format' | 'unknown_table' | 'unknown_column' | 'target_not_empty' | 'row_count',
    message: string,
  ) {
    super(message);
  }
}

/** Postgres caps one statement at 65,535 parameters; stay well below. */
const MAX_PARAMS = 30_000;
const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** A CSV cell back to a parameter: empty is NULL, except in a NOT NULL text column where it was ''. */
function value(cell: string, col: ManifestTable['columns'][number]): string | null {
  if (cell !== '') return cell;
  return !col.nullable && col.type === 'text' ? '' : null;
}

async function rowsOf(ex: DbOrTx, query: SQL) {
  return ((await ex.execute(query)) as unknown as { rows: Record<string, unknown>[] }).rows;
}

/** Exports made before the rename to Abhyudaya carry the old format name and stay restorable. */
const RESTORABLE_FORMATS = new Set(['abhyudaya-full-export', 'khel-pragati-full-export']);

/**
 * Loads a full export (FR-INT-06, `fullExport`) into a clean instance: a database that is migrated but holds
 * no data (not even the reference seed). Everything happens in one transaction, so a failed restore leaves
 * the target empty. Foreign keys and triggers are suspended while loading (`session_replication_role`,
 * which needs a superuser on PostgreSQL), so the stored `server_seq`, versions and audit hashes are kept
 * exactly. Sequences then continue from where the source stood.
 *
 * Secrets left out of the export (password and PIN hashes, device secrets) stay empty: officials set a
 * new password and devices sign in again with an SMS code.
 */
export async function restoreFullExport(db: Db, zipBytes: Uint8Array): Promise<RestoreSummary> {
  const zip = await JSZip.loadAsync(zipBytes);
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile)
    throw new RestoreError('bad_format', 'Not an Abhyudaya export: manifest.json is missing');
  const manifest = JSON.parse(await manifestFile.async('string')) as Manifest;
  if (!RESTORABLE_FORMATS.has(manifest.format) || manifest.version !== 1)
    throw new RestoreError('bad_format', `Unsupported export format ${manifest.format} v${manifest.version}`);

  const live = new Map(
    (Object.values(schema) as unknown[])
      .filter((t): t is PgTable => is(t, PgTable))
      .map((t) => [getTableName(t), new Set(Object.values(getTableColumns(t)).map((c) => c.name))]),
  );
  for (const t of manifest.tables) {
    if (privateWearableTables.includes(t.name))
      throw new RestoreError('unknown_table', 'Wearable records require fresh consent');
    const cols = live.get(t.name);
    if (!cols) throw new RestoreError('unknown_table', `This version has no table ${t.name}`);
    const missing = t.columns.find((c) => !cols.has(c.name));
    if (missing)
      throw new RestoreError('unknown_column', `This version has no column ${t.name}.${missing.name}`);
  }

  return db.transaction(async (tx) => {
    for (const t of manifest.tables) {
      const [row] = await rowsOf(tx, sql.raw(`select exists (select 1 from ${ident(t.name)}) as "any"`));
      if (row?.any)
        throw new RestoreError(
          'target_not_empty',
          `The target already holds data (${t.name}); restore needs a clean instance`,
        );
    }
    await tx.execute(sql`set local session_replication_role = replica`);
    const identity = new Set(
      (
        await rowsOf(
          tx,
          sql`select table_name || '.' || column_name as k from information_schema.columns
              where table_schema = 'public' and is_identity = 'YES'`,
        )
      ).map((r) => String(r.k)),
    );

    let total = 0;
    for (const t of manifest.tables) {
      const file = zip.file(t.file);
      if (!file) throw new RestoreError('bad_format', `The export is missing ${t.file}`);
      const [header, ...lines] = parseCsv(await file.async('string')).filter(
        (r) => r.length > 1 || r[0] !== '',
      );
      const expected = t.columns.map((c) => c.name);
      if (!header || header.join(',') !== expected.join(','))
        throw new RestoreError('bad_format', `${t.file}: the header does not match the manifest`);
      if (lines.length !== t.rows)
        throw new RestoreError('row_count', `${t.file}: ${lines.length} rows, the manifest says ${t.rows}`);

      const overriding = t.columns.some((c) => identity.has(`${t.name}.${c.name}`))
        ? sql.raw(' overriding system value')
        : sql.raw('');
      const colList = sql.raw(t.columns.map((c) => ident(c.name)).join(', '));
      const perBatch = Math.max(1, Math.floor(MAX_PARAMS / t.columns.length));
      for (let i = 0; i < lines.length; i += perBatch) {
        const tuples = lines.slice(i, i + perBatch).map(
          (cells) =>
            sql`(${sql.join(
              t.columns.map((c, j) => sql`${value(cells[j] ?? '', c)}::${sql.raw(c.type)}`),
              sql`, `,
            )})`,
        );
        await tx.execute(
          sql`insert into ${sql.raw(ident(t.name))} (${colList})${overriding} values ${sql.join(tuples, sql`, `)}`,
        );
      }
      total += lines.length;

      // Identity columns (the audit sequence number) continue after the highest restored value.
      for (const c of t.columns.filter((x) => identity.has(`${t.name}.${x.name}`)))
        await tx.execute(
          sql.raw(
            `select setval(pg_get_serial_sequence('${ident(t.name)}', '${c.name}'), greatest(coalesce(max(${ident(c.name)}), 0), 1), max(${ident(c.name)}) is not null) from ${ident(t.name)}`,
          ),
        );
    }

    for (const [name, last] of Object.entries(manifest.sequences ?? {}))
      await tx.execute(sql`select setval(${name}::regclass, ${last}::bigint, true)`);
    // The sync cursor must be past every restored row even for an export without sequence positions.
    const seqTables = manifest.tables.filter((t) => t.columns.some((c) => c.name === 'server_seq'));
    if (seqTables.length) {
      const [m] = await rowsOf(
        tx,
        sql.raw(
          `select coalesce(max(v), 0)::text as m from (${seqTables.map((t) => `select max(server_seq) v from ${ident(t.name)}`).join(' union all ')}) x`,
        ),
      );
      if (Number(m?.m) > 0)
        await tx.execute(
          sql`select setval('sync_seq', greatest(${Number(m!.m)}::bigint, (select last_value from sync_seq)))`,
        );
    }
    return { tables: manifest.tables.length, rows: total };
  });
}
