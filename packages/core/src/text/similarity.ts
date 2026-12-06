import { phoneticKey } from './transliterate';

/** Jaro-Winkler similarity in [0, 1]. */
export function jaroWinkler(a: string, b: string, prefixScale = 0.1): number {
  if (a === b) return a.length === 0 ? 1 : 1;
  if (!a.length || !b.length) return 0;
  const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const aMatch = new Array<boolean>(a.length).fill(false);
  const bMatch = new Array<boolean>(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    const lo = Math.max(0, i - window);
    const hi = Math.min(b.length - 1, i + window);
    for (let j = lo; j <= hi; j++) {
      if (bMatch[j] || a[i] !== b[j]) continue;
      aMatch[i] = bMatch[j] = true;
      matches++;
      break;
    }
  }
  if (matches === 0) return 0;
  let k = 0;
  let transpositions = 0;
  for (let i = 0; i < a.length; i++) {
    if (!aMatch[i]) continue;
    while (!bMatch[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }
  const m = matches;
  const jaro = (m / a.length + m / b.length + (m - transpositions / 2) / m) / 3;
  let prefix = 0;
  for (let i = 0; i < Math.min(4, a.length, b.length) && a[i] === b[i]; i++) prefix++;
  return jaro + prefix * prefixScale * (1 - jaro);
}

/**
 * Name similarity across scripts: phonetic keys, then best token alignment (order-insensitive),
 * so "Kumar Ram" ≈ "राम कुमार".
 */
export function nameSimilarity(a: string, b: string): number {
  return tokenSimilarity(nameTokens(a), nameTokens(b));
}

/** Phonetic tokens of a name, for callers that compare one name against many. */
export const nameTokens = (name: string): string[] => phoneticKey(name).split(' ').filter(Boolean);

/** Similarity of two pre-tokenised names (see `nameTokens`). */
export function tokenSimilarity(ta: string[], tb: string[]): number {
  const aligned = alignTokens(ta, tb);
  if (!aligned) return 0;
  return mean(aligned.sims) * aligned.coveragePenalty;
}

/**
 * Stricter similarity for duplicate detection: the mean blended with the weakest aligned token, so a shared
 * surname cannot hide a different first name ("Anjali Nishad" vs "Kajal Nishad" are sisters, not one girl).
 */
export function strictTokenSimilarity(ta: string[], tb: string[]): number {
  const aligned = alignTokens(ta, tb);
  if (!aligned) return 0;
  return ((mean(aligned.sims) + Math.min(...aligned.sims)) / 2) * aligned.coveragePenalty;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Best order-insensitive alignment of the shorter name's tokens onto the longer name's. */
function alignTokens(ta: string[], tb: string[]): { sims: number[]; coveragePenalty: number } | null {
  if (!ta.length || !tb.length) return null;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const used = new Set<number>();
  const sims = short.map((s) => {
    let best = 0;
    let bestIdx = -1;
    long.forEach((l, idx) => {
      if (used.has(idx)) return;
      const sim = jaroWinkler(s, l);
      if (sim > best) {
        best = sim;
        bestIdx = idx;
      }
    });
    if (bestIdx >= 0) used.add(bestIdx);
    return best;
  });
  // Penalise missing tokens lightly (middle names are often omitted).
  return { sims, coveragePenalty: 0.85 + 0.15 * (short.length / long.length) };
}
