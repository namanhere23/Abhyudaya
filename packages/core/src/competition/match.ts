import { dobBand } from '../registry/duplicates';
import { nameTokens, strictTokenSimilarity, tokenSimilarity } from '../text/similarity';

export interface MatchCandidate {
  id: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
  dateOfBirth: string;
  institutionName: string | null;
}

/** Weights and threshold for matching sheet rows to registered athletes (config, editable). */
export interface MatchConfig {
  weights: { name: number; dob: number; institution: number };
  /** Credit for a date of birth that is near (typo, swapped day and month) rather than exact. */
  dobNearCredit: number;
  /** Below this score a row is left unmatched for the reviewer. */
  minScore: number;
}

export interface RowMatch {
  athleteId: string;
  humanId: string;
  name: string;
  /** 0–1. */
  score: number;
}

/**
 * The registered athlete a sheet row most likely names: name similarity across both scripts, date of
 * birth and institution, weighted. When a part is missing on the sheet, its weight is left out of the
 * total so a sheet without birth dates is not penalised. A suggestion only: a person confirms every row.
 */
export function matchRow(
  row: { name: string; dob?: string | null; institution?: string | null },
  candidates: readonly MatchCandidate[],
  cfg: MatchConfig,
): RowMatch | null {
  const rowTokens = nameTokens(row.name);
  if (!rowTokens.length) return null;
  const instTokens = row.institution ? nameTokens(row.institution) : [];
  let best: RowMatch | null = null;
  for (const c of candidates) {
    const names = [c.nameEn, c.nameHi].filter((n): n is string => !!n).map(nameTokens);
    const nameSim = Math.max(0, ...names.map((n) => strictTokenSimilarity(rowTokens, n)));
    let total = cfg.weights.name * nameSim;
    let weight = cfg.weights.name;
    if (row.dob) {
      const band = dobBand(row.dob, c.dateOfBirth);
      total += cfg.weights.dob * (band === 'exact' ? 1 : band === 'near' ? cfg.dobNearCredit : 0);
      weight += cfg.weights.dob;
    }
    if (instTokens.length && c.institutionName) {
      total += cfg.weights.institution * tokenSimilarity(instTokens, nameTokens(c.institutionName));
      weight += cfg.weights.institution;
    }
    const score = Math.round((total / weight) * 1000) / 1000;
    if (score >= cfg.minScore && (!best || score > best.score))
      best = { athleteId: c.id, humanId: c.humanId, name: c.nameEn, score };
  }
  return best;
}
