import { and, inArray, sql } from 'drizzle-orm';
import { canonicalJson, type AthleteAnalytics } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';

export interface AthleteOutput {
  athleteId: string;
  sportId: string | null;
  out: AthleteAnalytics;
}

export interface WriteStats {
  derived: number;
  progress: number;
  metrics: number;
  maturity: number;
}

export interface StatusChange {
  athleteId: string;
  from: string | null;
  to: string | null;
  cycleEnd: string | null;
}

const same = (a: unknown, b: unknown) => canonicalJson(a ?? null) === canonicalJson(b ?? null);

/**
 * Stores a batch of athletes' analytics. Only rows whose content changed are written, so a nightly rerun
 * does not push unchanged rows to every device; rows that no longer apply are tombstoned (synced tables) or
 * deleted (server-only tables).
 */
export async function writeBatch(
  tx: DbOrTx,
  batch: readonly AthleteOutput[],
  configVersion: string,
): Promise<{ stats: WriteStats; changes: StatusChange[] }> {
  const ids = batch.map((b) => b.athleteId);
  const stats: WriteStats = { derived: 0, progress: 0, metrics: 0, maturity: 0 };
  if (!ids.length) return { stats, changes: [] };
  const now = new Date();

  /* derived scores (server-only, one per result) */
  const d = s.derivedScores;
  const haveDerived = await tx.select().from(d).where(inArray(d.athleteId, ids));
  const derivedBy = new Map(haveDerived.map((r) => [r.resultId, r]));
  const wantDerived = batch.flatMap((b) =>
    b.out.derived.map((x) => ({
      resultId: x.resultId,
      athleteId: b.athleteId,
      testCode: x.testCode,
      ageAtTest: x.ageAtTest,
      adjustedValue: x.adjustedValue,
      z: x.z,
      percentile: x.percentile,
      maturityAdjustedPercentile: x.maturityAdjustedPercentile,
      provisional: x.provisional,
      normVersion: x.normVersion,
    })),
  );
  const wantIds = new Set(wantDerived.map((x) => x.resultId));
  const goneDerived = haveDerived.filter((r) => !wantIds.has(r.resultId)).map((r) => r.id);
  if (goneDerived.length) await tx.delete(d).where(inArray(d.id, goneDerived));
  const changedDerived = wantDerived.filter((x) => {
    const h = derivedBy.get(x.resultId);
    return !h || !same(pick(h, x), x);
  });
  for (let i = 0; i < changedDerived.length; i += 500)
    await tx
      .insert(d)
      .values(changedDerived.slice(i, i + 500))
      .onConflictDoUpdate({
        target: d.resultId,
        set: {
          athleteId: sql`excluded.athlete_id`,
          testCode: sql`excluded.test_code`,
          ageAtTest: sql`excluded.age_at_test`,
          adjustedValue: sql`excluded.adjusted_value`,
          z: sql`excluded.z`,
          percentile: sql`excluded.percentile`,
          maturityAdjustedPercentile: sql`excluded.maturity_adjusted_percentile`,
          provisional: sql`excluded.provisional`,
          normVersion: sql`excluded.norm_version`,
          updatedAt: now,
        },
      });
  stats.derived = changedDerived.length + goneDerived.length;

  /* maturity estimates (server-only): replaced per athlete when they change */
  const me = s.maturityEstimates;
  const haveMat = await tx.select().from(me).where(inArray(me.athleteId, ids));
  for (const b of batch) {
    const have = haveMat
      .filter((m) => m.athleteId === b.athleteId)
      .map((m) => ({
        measuredOn: m.measuredOn,
        offsetYears: m.offsetYears,
        errorYears: m.errorYears,
        method: m.method,
        category: m.category,
      }))
      .sort((x, y) => x.measuredOn.localeCompare(y.measuredOn));
    if (same(have, b.out.maturity)) continue;
    await tx.delete(me).where(inArray(me.athleteId, [b.athleteId]));
    if (b.out.maturity.length)
      await tx.insert(me).values(b.out.maturity.map((m) => ({ ...m, athleteId: b.athleteId })));
    stats.maturity += 1;
  }

  /* progress status per cycle (synced) */
  const ps = s.progressStatus;
  const haveStatus = await tx.select().from(ps).where(inArray(ps.athleteId, ids));
  const changes: StatusChange[] = [];
  for (const b of batch) {
    const have = haveStatus.filter((r) => r.athleteId === b.athleteId);
    const prevLatest = have.find((r) => r.isLatest && !r.deletedAt) ?? null;
    const rows = b.out.progress.map((p, i, all) => ({
      athleteId: b.athleteId,
      sportId: b.sportId,
      cycleEnd: p.cycleEnd,
      compositeC: p.compositeC,
      cByTest: p.cByTest,
      status: p.status,
      reasons: p.reasons,
      ruleVersion: p.ruleVersion,
      inputs: p.inputs,
      isLatest: i === all.length - 1,
    }));
    for (const row of rows) {
      const h = have.find((x) => x.cycleEnd === row.cycleEnd);
      if (!h) {
        await tx.insert(ps).values(row);
        stats.progress++;
      } else if (h.deletedAt || !same(pick(h, row), row)) {
        await tx
          .update(ps)
          .set({ ...row, deletedAt: null, updatedAt: now })
          .where(sql`${ps.id} = ${h.id}`);
        stats.progress++;
      }
    }
    const stale = have
      .filter((h) => !h.deletedAt && !rows.some((r) => r.cycleEnd === h.cycleEnd))
      .map((h) => h.id);
    if (stale.length) {
      await tx
        .update(ps)
        .set({ deletedAt: now, isLatest: false, updatedAt: now })
        .where(inArray(ps.id, stale));
      stats.progress += stale.length;
    }
    const latest = rows[rows.length - 1] ?? null;
    if ((prevLatest?.status ?? null) !== (latest?.status ?? null))
      changes.push({
        athleteId: b.athleteId,
        from: prevLatest?.status ?? null,
        to: latest?.status ?? null,
        cycleEnd: latest?.cycleEnd ?? null,
      });
  }

  /* metric scores per cycle (synced) */
  const ms = s.metricScores;
  const haveMetric = await tx.select().from(ms).where(inArray(ms.athleteId, ids));
  const metricBy = new Map(haveMetric.map((r) => [`${r.athleteId}|${r.metricCode}|${r.asOf}`, r]));
  const inserts: (typeof ms.$inferInsert)[] = [];
  const wanted = new Set<string>();
  for (const b of batch)
    for (const m of b.out.metrics) {
      const key = `${b.athleteId}|${m.metricCode}|${m.asOf}`;
      wanted.add(key);
      const explanation = m.explanation as Record<string, unknown>;
      const row = {
        athleteId: b.athleteId,
        metricCode: m.metricCode,
        asOf: m.asOf,
        score: m.score,
        coverage: m.coverage,
        band: m.band,
        inputs: (explanation.inputs as unknown[]) ?? [],
        explanation: { ...explanation, provisional: m.provisional },
        configVersion,
      };
      const h = metricBy.get(key);
      if (!h) inserts.push(row);
      else if (h.deletedAt || !same(pick(h, row), row)) {
        await tx
          .update(ms)
          .set({ ...row, deletedAt: null, updatedAt: now })
          .where(sql`${ms.id} = ${h.id}`);
        stats.metrics++;
      }
    }
  for (let i = 0; i < inserts.length; i += 300) await tx.insert(ms).values(inserts.slice(i, i + 300));
  stats.metrics += inserts.length;
  const staleMetrics = haveMetric
    .filter((h) => !h.deletedAt && !wanted.has(`${h.athleteId}|${h.metricCode}|${h.asOf}`))
    .map((h) => h.id);
  if (staleMetrics.length) {
    await tx
      .update(ms)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(inArray(ms.id, staleMetrics)));
    stats.metrics += staleMetrics.length;
  }
  return { stats, changes };
}

/** The stored row's values for the keys of the wanted row, for comparison. */
function pick<T extends object>(have: Record<string, unknown>, want: T): T {
  return Object.fromEntries(Object.keys(want).map((k) => [k, have[k]])) as T;
}
