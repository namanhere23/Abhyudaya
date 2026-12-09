/**
 * Minimum-cost assignment (Hungarian algorithm, O(n²m)) for small rectangular cost matrices: tracker
 * association and player re-identification (P25). Returns, for each row, the chosen column or -1.
 */
export function hungarian(cost: readonly (readonly number[])[]): number[] {
  const rows = cost.length;
  const cols = rows ? cost[0]!.length : 0;
  if (!rows || !cols) return new Array<number>(rows).fill(-1);
  if (rows > cols) {
    const transposed = Array.from({ length: cols }, (_, c) => cost.map((row) => row[c]!));
    const byCol = hungarian(transposed);
    const out = new Array<number>(rows).fill(-1);
    byCol.forEach((r, c) => {
      if (r >= 0) out[r] = c;
    });
    return out;
  }
  const u = new Array<number>(rows + 1).fill(0);
  const v = new Array<number>(cols + 1).fill(0);
  const p = new Array<number>(cols + 1).fill(0);
  const way = new Array<number>(cols + 1).fill(0);
  for (let i = 1; i <= rows; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(cols + 1).fill(Number.POSITIVE_INFINITY);
    const used = new Array<boolean>(cols + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0]!;
      let delta = Number.POSITIVE_INFINITY;
      let j1 = 0;
      for (let j = 1; j <= cols; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1]![j - 1]! - u[i0]! - v[j]!;
        if (cur < minv[j]!) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j]! < delta) {
          delta = minv[j]!;
          j1 = j;
        }
      }
      for (let j = 0; j <= cols; j++) {
        if (used[j]) {
          u[p[j]!] = u[p[j]!]! + delta;
          v[j] = v[j]! - delta;
        } else minv[j] = minv[j]! - delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0]!;
      p[j0] = p[j1]!;
      j0 = j1;
    } while (j0);
  }
  const out = new Array<number>(rows).fill(-1);
  for (let j = 1; j <= cols; j++) if (p[j]) out[p[j]! - 1] = j - 1;
  return out;
}

/** Assignment that refuses pairs costing more than `maxCost`. Returns [row, column] pairs. */
export function assignWithin(cost: readonly (readonly number[])[], maxCost: number): [number, number][] {
  const capped = cost.map((row) =>
    row.map((c) => (Number.isFinite(c) ? Math.min(c, maxCost * 10 + 1) : maxCost * 10 + 1)),
  );
  return hungarian(capped)
    .map((c, r) => [r, c] as [number, number])
    .filter(([r, c]) => c >= 0 && cost[r]![c]! <= maxCost);
}
