import type { Sex } from '../codes';
import { nameTokens, strictTokenSimilarity } from '../text/similarity';

/** What duplicate detection compares (PRD FR-REG-03). */
export interface DuplicateSubject {
  id?: string;
  nameEn: string;
  nameHi?: string | null;
  dateOfBirth: string;
  sex: Sex;
  districtId?: string | null;
  /** Guardian phones and the athlete's own phone. */
  phones?: (string | null | undefined)[];
}

/**
 * Evidence points (config `registry.duplicate`, editable): each field adds or subtracts points, the way a
 * record-linkage model weighs agreement and disagreement. A pair at or above `threshold` is flagged.
 */
export interface DuplicateConfig {
  threshold: number;
  /** [minimum similarity, points], highest first; a name below every band scores `nameElse`. */
  name: [number, number][];
  nameElse: number;
  dob: { exact: number; near: number; sameYear: number; else: number };
  phone: { match: number; mismatch: number };
  district: { match: number; mismatch: number };
  sexMismatch: number;
}

export interface PreparedSubject {
  subject: DuplicateSubject;
  names: string[][];
  phones: Set<string>;
}

export interface DuplicateParts {
  name: number;
  dob: number;
  phone: number;
  district: number;
  sex: number;
  nameSimilarity: number;
}

export interface DuplicateMatch<T extends DuplicateSubject = DuplicateSubject> {
  candidate: T;
  score: number;
  parts: DuplicateParts;
}

/** Last ten digits of an Indian mobile number, or null. */
export function normalisePhone(p: string | null | undefined): string | null {
  const digits = (p ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}

export function prepareSubject(subject: DuplicateSubject): PreparedSubject {
  const names = [subject.nameEn, subject.nameHi]
    .filter((n): n is string => !!n && !!n.trim())
    .map(nameTokens)
    .filter((t) => t.length);
  const phones = new Set((subject.phones ?? []).map(normalisePhone).filter((p): p is string => !!p));
  return { subject, names, phones };
}

/** How close two dates of birth are, as a band: typing slips count as "near". */
export function dobBand(a: string, b: string): 'exact' | 'near' | 'sameYear' | 'else' {
  if (a === b) return 'exact';
  const [ay, am, ad] = a.split('-').map(Number) as [number, number, number];
  const [by, bm, bd] = b.split('-').map(Number) as [number, number, number];
  if (ay === by && am === bd && ad === bm) return 'near'; // day and month swapped
  if (ay === by && am === bm && Math.abs(ad - bd) <= 2) return 'near';
  if (am === bm && ad === bd && Math.abs(ay - by) === 1) return 'near';
  let differing = 0;
  const da = a.replace(/-/g, '');
  const db = b.replace(/-/g, '');
  for (let i = 0; i < Math.min(da.length, db.length); i++) if (da[i] !== db[i]) differing++;
  if (differing === 1) return 'near'; // one mistyped digit
  return ay === by ? 'sameYear' : 'else';
}

function namePoints(sim: number, cfg: DuplicateConfig): number {
  for (const [min, points] of cfg.name) if (sim >= min) return points;
  return cfg.nameElse;
}

const maxNamePoints = (cfg: DuplicateConfig) => Math.max(cfg.nameElse, ...cfg.name.map(([, p]) => p));

/** Best similarity over every script pairing (English and Hindi names on either side). */
function bestNameSimilarity(a: PreparedSubject, b: PreparedSubject): number {
  let best = 0;
  for (const x of a.names) for (const y of b.names) best = Math.max(best, strictTokenSimilarity(x, y));
  return best;
}

/**
 * Points for one pair, or null when the pair cannot reach the threshold even with a perfect name match
 * (lets callers skip the costly name comparison).
 */
export function scorePair(a: PreparedSubject, b: PreparedSubject, cfg: DuplicateConfig): DuplicateMatch | null {
  const dob = cfg.dob[dobBand(a.subject.dateOfBirth, b.subject.dateOfBirth)];
  let phone = 0;
  if (a.phones.size && b.phones.size) {
    phone = [...a.phones].some((p) => b.phones.has(p)) ? cfg.phone.match : cfg.phone.mismatch;
  }
  let district = 0;
  if (a.subject.districtId && b.subject.districtId) {
    district = a.subject.districtId === b.subject.districtId ? cfg.district.match : cfg.district.mismatch;
  }
  const sex = a.subject.sex === b.subject.sex ? 0 : cfg.sexMismatch;
  const partial = dob + phone + district + sex;
  if (partial + maxNamePoints(cfg) < cfg.threshold) return null;
  const nameSimilarity = bestNameSimilarity(a, b);
  const name = namePoints(nameSimilarity, cfg);
  return {
    candidate: b.subject,
    score: partial + name,
    parts: { name, dob, phone, district, sex, nameSimilarity },
  };
}

/** Candidates in `pool` that look like `subject`, best first. The subject itself (same id) is skipped. */
export function findDuplicates<T extends DuplicateSubject>(
  subject: DuplicateSubject,
  pool: T[],
  cfg: DuplicateConfig,
): DuplicateMatch<T>[] {
  const a = prepareSubject(subject);
  const out: DuplicateMatch<T>[] = [];
  for (const candidate of pool) {
    if (subject.id && candidate.id === subject.id) continue;
    const m = scorePair(a, prepareSubject(candidate), cfg);
    if (m && m.score >= cfg.threshold) out.push(m as DuplicateMatch<T>);
  }
  return out.sort((x, y) => y.score - x.score);
}
