import JSZip from 'jszip';
import { privateWearableTables } from '../wearables/privacy';
import { getTableColumns, getTableName, is, sql, type Column } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { schema, type Db } from '@khel/db';
import type { ConfigService } from '../config/service';

export interface FullExportSettings {
  /** Tables never exported: one-time codes, token hashes and other secrets. */
  excludeTables: string[];
  /** Columns left out of otherwise exported tables (password and PIN hashes …). */
  excludeColumns: Record<string, string[]>;
}

/**
 * A raw CSV cell: the export is a backup, so values are written exactly as stored. JSON columns are always
 * JSON text, so a JSON string such as "en" stays a string and the file can be restored.
 */
function cell(v: unknown, json = false): string {
  if (v === null || v === undefined) return '';
  const s =
    v instanceof Date
      ? v.toISOString()
      : json || typeof v === 'object'
        ? JSON.stringify(v)
        : String(v as string);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Every table of the state's data as CSV in one zip, with a JSON manifest describing each file's columns
 * and types (FR-INT-06). Secrets listed in `exports.full` are left out.
 */
export async function fullExport(db: Db, config: ConfigService, meta: { by: string; now?: Date }) {
  const settings = await config.get<FullExportSettings>('exports.full');
  const excludedTables = [...new Set([...settings.excludeTables, ...privateWearableTables])];
  const zip = new JSZip();
  const tables = (Object.values(schema) as unknown[])
    .filter((t): t is PgTable => is(t, PgTable))
    .map((t) => ({ name: getTableName(t), columns: Object.values(getTableColumns(t)) as Column[] }))
    .filter((t) => !excludedTables.includes(t.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  const manifest = {
    format: 'abhyudaya-full-export',
    version: 1,
    generatedAt: (meta.now ?? new Date()).toISOString(),
    generatedBy: meta.by,
    encoding:
      'UTF-8, comma-separated, RFC 4180 quoting; JSON columns as JSON text; timestamps in ISO 8601 UTC',
    excludedTables,
    /**
     * Where each sequence stands (human ID numbers, the sync cursor), so a restore continues from here and
     * never issues a State Athlete or Coach ID twice.
     */
    sequences: {} as Record<string, number>,
    tables: [] as {
      name: string;
      file: string;
      rows: number;
      columns: { name: string; type: string; nullable: boolean }[];
    }[],
  };

  for (const t of tables) {
    const skip = new Set(settings.excludeColumns[t.name] ?? []);
    const cols = t.columns.filter((c) => !skip.has(c.name));
    const res = (await db.execute(
      sql.raw(`select ${cols.map((c) => `"${c.name}"`).join(', ')} from "${t.name}"`),
    )) as unknown as { rows: Record<string, unknown>[] };
    const header = cols.map((c) => cell(c.name)).join(',');
    const json = cols.map((c) => c.getSQLType() === 'jsonb');
    // Physical row order changes after updates and restores, including for tables with composite keys.
    const lines = res.rows.map((r) => cols.map((c, i) => cell(r[c.name], json[i])).join(',')).sort();
    const file = `tables/${t.name}.csv`;
    zip.file(file, [header, ...lines, ''].join('\r\n'));
    manifest.tables.push({
      name: t.name,
      file,
      rows: res.rows.length,
      columns: cols.map((c) => ({ name: c.name, type: c.getSQLType(), nullable: !c.notNull })),
    });
  }
  const seqs = (await db.execute(
    sql.raw(
      `select sequencename as name, last_value::text as value from pg_sequences where schemaname = 'public' and last_value is not null order by sequencename`,
    ),
  )) as unknown as { rows: { name: string; value: string }[] };
  for (const q of seqs.rows) manifest.sequences[q.name] = Number(q.value);
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return { bytes, manifest };
}
