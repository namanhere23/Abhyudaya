import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createTestDb } from '@khel/db/testing';
import type { DbHandle } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';
import { AuditService } from '../../plugins/audit';
import { ConfigService } from '../config/service';
import { fullExport } from './full-export';
import { restoreFullExport } from './full-restore';

let h: Harness;
let source: Awaited<ReturnType<typeof fullExport>>;

const files = async (bytes: Uint8Array) => {
  const zip = await JSZip.loadAsync(bytes);
  const out = new Map<string, string>();
  for (const name of Object.keys(zip.files).filter((n) => n.startsWith('tables/') && !zip.files[n]!.dir))
    out.set(name, await zip.file(name)!.async('string'));
  return out;
};

beforeAll(async () => {
  h = await createHarness();
  // Give the chain a few links so the restored audit log has something to verify.
  for (let i = 0; i < 3; i++)
    await h.app.services.audit.append({ action: 'test.event', objectType: 'test', details: { i } });
  source = await fullExport(h.handle.db, h.app.services.config, { by: 'test' });
}, 240_000);
afterAll(() => h?.close());

describe('restore a full export into a clean instance (FR-INT-06, P21-T05)', () => {
  let target: DbHandle;
  beforeAll(async () => {
    target = await createTestDb({ reference: false });
  }, 240_000);
  afterAll(() => target?.close());

  it('round-trips every table, keeps the audit chain valid and continues the sequences', async () => {
    const summary = await restoreFullExport(target.db, source.bytes);
    expect(summary.tables).toBe(source.manifest.tables.length);
    expect(summary.rows).toBe(source.manifest.tables.reduce((n, t) => n + t.rows, 0));

    const again = await fullExport(target.db, new ConfigService(target.db), { by: 'test' });
    const [before, after] = [await files(source.bytes), await files(again.bytes)];
    expect([...after.keys()]).toEqual([...before.keys()]);
    for (const [name, csv] of before) expect(after.get(name), name).toBe(csv);
    expect(again.manifest.sequences).toEqual(source.manifest.sequences);

    const verified = await new AuditService(target.db).verify();
    expect(verified.ok).toBe(true);
    expect(verified.checked).toBeGreaterThanOrEqual(3);

    // New writes continue after the restored numbers: no audit sequence number is used twice.
    await new AuditService(target.db).append({ action: 'test.after_restore', objectType: 'test' });
    expect((await new AuditService(target.db).verify()).ok).toBe(true);
  }, 240_000);

  it('refuses a target that already holds data', async () => {
    await expect(restoreFullExport(target.db, source.bytes)).rejects.toMatchObject({
      code: 'target_not_empty',
    });
  });

  it('refuses a file that is not an export', async () => {
    const zip = new JSZip();
    zip.file('manifest.json', JSON.stringify({ format: 'something-else', version: 1, tables: [] }));
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    await expect(restoreFullExport(target.db, bytes)).rejects.toMatchObject({ code: 'bad_format' });
    await expect(restoreFullExport(target.db, new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });

  it('leaves a clean target empty when the restore fails part way', async () => {
    const fresh = await createTestDb({ reference: false });
    try {
      const zip = await JSZip.loadAsync(source.bytes);
      const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
      const last = manifest.tables[manifest.tables.length - 1];
      last.rows += 1; // the last table's file no longer matches: fails after the others are loaded
      zip.file('manifest.json', JSON.stringify(manifest));
      const broken = await zip.generateAsync({ type: 'uint8array' });
      await expect(restoreFullExport(fresh.db, broken)).rejects.toMatchObject({ code: 'row_count' });
      const res = (await fresh.db.execute(sql`select count(*)::int n from athletes`)) as unknown as {
        rows: { n: number }[];
      };
      expect(res.rows[0]!.n).toBe(0);
    } finally {
      await fresh.close();
    }
  }, 240_000);
});
