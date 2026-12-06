import { eq, ne } from 'drizzle-orm';
import { canonicalJson, fitNorms, type NormRow, type NormSample, type Sex } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import { activeNorms, shortHash } from './settings';

export interface NormChoice {
  id: string;
  rows: NormRow[];
  version: string;
  fitted: boolean;
}

/**
 * The norm version the run scores against. Until one is active, or when a refit is asked for, norms are
 * fitted from the results held (PRD §15.2 cold start): provisional below the configured band size, labelled
 * `synthetic` when the data is the demo's, and `fitted` otherwise. Published reference norms loaded later
 * simply become the active version.
 */
export async function chooseNorms(
  ex: DbOrTx,
  opts: {
    refit: boolean;
    demo: boolean;
    minNFinal: number;
    asOf: string;
    samples: () => Promise<(NormSample & { athleteId: string })[]>;
  },
): Promise<NormChoice | null> {
  const active = await activeNorms(ex);
  if (active && !opts.refit) return { ...active, fitted: false };
  const rows = fitNorms(await opts.samples(), { minNFinal: opts.minNFinal });
  if (!rows.length) return active ? { ...active, fitted: false } : null;
  const source = opts.demo ? 'synthetic' : 'fitted';
  const code = `${source}-${opts.asOf}-${shortHash(canonicalJson(rows))}`;
  const [existing] = await ex
    .select({ id: s.normVersions.id })
    .from(s.normVersions)
    .where(eq(s.normVersions.code, code));
  let id = existing?.id;
  if (!id) {
    const provisional = rows.filter((r) => r.provisional).length;
    const [v] = await ex
      .insert(s.normVersions)
      .values({
        code,
        source,
        isActive: false,
        description:
          `${source === 'synthetic' ? 'Synthetic demo norms' : 'Norms fitted from Uttar Pradesh results'} ` +
          `(${rows.length} age bands, ${provisional} provisional), fitted on ${opts.asOf}`,
      })
      .returning({ id: s.normVersions.id });
    id = v!.id;
    for (let i = 0; i < rows.length; i += 500)
      await ex
        .insert(s.normTables)
        .values(rows.slice(i, i + 500).map((r) => ({ ...r, sex: r.sex as Sex, normVersionId: id! })));
  }
  await ex.update(s.normVersions).set({ isActive: false }).where(ne(s.normVersions.id, id));
  await ex.update(s.normVersions).set({ isActive: true }).where(eq(s.normVersions.id, id));
  return { id, rows, version: code, fitted: true };
}
