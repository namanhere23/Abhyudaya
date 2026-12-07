import type { NormRow } from '../assessment/norms';
import { normalCdf } from '../assessment/norms';
import type { Direction } from '../scoring/attempts';
import { normalQuantileOf, normResult } from './lms';

/**
 * Talent signals (PRD §15.6, FR-TAL-01): a weighted blend of maturity-adjusted performance, progress rate and
 * verified competition performance, with a bootstrap interval over measurement error and the cohort flags.
 * A screening aid: it never selects anyone. Pure, so a re-run on the same inputs gives the same numbers.
 */

export interface TalentTest {
  testCode: string;
  /** Percentile against age and sex norms (0–100). */
  percentile: number;
  /** Percentile against athletes of similar biological maturity, when maturity is known. */
  maturityAdjustedPercentile: number | null;
  /** Measurement error in z units: the test's typical error over the norm's spread at this age. */
  zError: number;
}

export interface TalentCompetition {
  /** Percentile in the result's age category (0–100). */
  percentile: number;
  /** Weight by verification state (`competitions.verification_weights`); 0 leaves it out. */
  weight: number;
}

export interface TalentFacts {
  athleteId: string;
  sportId: string | null;
  sex: string;
  ageYears: number;
  tests: readonly TalentTest[];
  /** Composite conditional progress of past cycles, oldest first. */
  cycleCs: readonly number[];
  competitions: readonly TalentCompetition[];
  maturityOffset: number | null;
  maturityCategory: string | null;
  trainingAgeYears: number | null;
  relativeAgeQuarter: number | null;
}

export interface TalentWeights {
  performance: number;
  progress: number;
  competition: number;
}

export interface TalentFlagRules {
  lowerBoundPercentile: number;
  fastLearnerTrainingAgeYears: number;
  fastLearnerTopPercent: number;
  lateDeveloperYears: number;
  lateDeveloperPercentile: number;
  bootstrapSamples: number;
}

/** `talent.signal`: how cycles, intervals and cohorts are formed. */
export interface TalentSignalSettings {
  progressCycles: number;
  intervalLevel: number;
  cohortMinSize: number;
  ageBandYears: number;
  seed: number;
}

export interface TalentComponents {
  performance: number | null;
  progress: number | null;
  competition: number | null;
}

export interface TalentSignal {
  signal: number;
  lower: number;
  upper: number;
  components: TalentComponents;
}

export type TalentFlag = 'high_signal' | 'fast_learner' | 'late_developer';

const round1 = (v: number) => Math.round(v * 10) / 10;
const clampP = (p: number) => Math.min(99.9, Math.max(0.1, p));
const mean = (xs: readonly number[]) => xs.reduce((a, v) => a + v, 0) / xs.length;

/** Seeded PRNG (mulberry32): the interval is reproducible for the same athlete and seed. */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    let t = (state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => {
    const u = Math.max(next(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
  };
  return { next, normal };
}

/** A 32-bit hash of a string (FNV-1a), to give each athlete their own bootstrap stream. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Linear-interpolated quantile (0–1) of a list. */
export function quantile(values: readonly number[], q: number): number {
  const xs = [...values].sort((a, b) => a - b);
  if (!xs.length) return Number.NaN;
  const pos = (xs.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return xs[lo]! + (xs[hi]! - xs[lo]!) * (pos - lo);
}

function components(f: TalentFacts, s: TalentSignalSettings): TalentComponents {
  const perf = f.tests.length ? mean(f.tests.map((t) => t.maturityAdjustedPercentile ?? t.percentile)) : null;
  const cs = f.cycleCs.slice(-s.progressCycles);
  const progress = cs.length ? normalCdf(mean(cs)) * 100 : null;
  const comps = f.competitions.filter((c) => c.weight > 0);
  const totalW = comps.reduce((a, c) => a + c.weight, 0);
  const competition = totalW > 0 ? comps.reduce((a, c) => a + c.percentile * c.weight, 0) / totalW : null;
  return { performance: perf, progress, competition };
}

function blend(c: TalentComponents, w: TalentWeights): number {
  let sum = 0;
  let weight = 0;
  for (const k of ['performance', 'progress', 'competition'] as const) {
    const v = c[k];
    if (v === null) continue;
    sum += v * w[k];
    weight += w[k];
  }
  return weight > 0 ? sum / weight : Number.NaN;
}

/**
 * The signal with its interval. Null without any goal-test result, since performance anchors the blend.
 * Each bootstrap sample re-draws every test's z within its measurement error; the progress mean moves with
 * the error of a difference of two measurements, shrinking with the number of cycles averaged.
 */
export function talentSignal(
  f: TalentFacts,
  weights: TalentWeights,
  rules: Pick<TalentFlagRules, 'bootstrapSamples'>,
  s: TalentSignalSettings,
): TalentSignal | null {
  const comp = components(f, s);
  if (comp.performance === null) return null;
  const point = blend(comp, weights);
  const rng = seededRandom(hash32(f.athleteId) ^ s.seed);
  const zs = f.tests.map((t) => ({
    z: normalQuantileOf(clampP(t.maturityAdjustedPercentile ?? t.percentile) / 100),
    e: t.zError,
  }));
  const cs = f.cycleCs.slice(-s.progressCycles);
  const meanZErr = mean(f.tests.map((t) => t.zError));
  const cErr = cs.length ? (Math.SQRT2 * meanZErr) / Math.sqrt(cs.length) : 0;
  const samples: number[] = [];
  for (let b = 0; b < rules.bootstrapSamples; b++) {
    const performance = mean(zs.map(({ z, e }) => normalCdf(z + rng.normal() * e) * 100));
    const progress = cs.length ? normalCdf(mean(cs) + rng.normal() * cErr) * 100 : null;
    samples.push(blend({ performance, progress, competition: comp.competition }, weights));
  }
  const tail = (1 - s.intervalLevel) / 2;
  return {
    signal: round1(point),
    lower: round1(Math.min(point, quantile(samples, tail))),
    upper: round1(Math.max(point, quantile(samples, 1 - tail))),
    components: {
      performance: round1(comp.performance),
      progress: comp.progress === null ? null : round1(comp.progress),
      competition: comp.competition === null ? null : round1(comp.competition),
    },
  };
}

export interface CohortEntry {
  athleteId: string;
  sportId: string | null;
  sex: string;
  ageYears: number;
  signal: TalentSignal;
  trainingAgeYears: number | null;
  maturityOffset: number | null;
}

/** The cohort an athlete is compared with: same sport and sex, in age bands of `ageBandYears`. */
export function cohortKey(
  e: Pick<CohortEntry, 'sportId' | 'sex' | 'ageYears'>,
  s: TalentSignalSettings,
): string {
  return `${e.sportId ?? '-'}|${e.sex}|${Math.floor(e.ageYears / s.ageBandYears)}`;
}

/**
 * Flags (PRD §15.6): the lower bound at or above the cohort's P85; a fast learner (short training age, top
 * progress); a late developer (maturity well behind the cohort, high maturity-adjusted percentile).
 * Cohorts smaller than `cohortMinSize` are too small to compare against and raise no flags.
 */
export function cohortFlags(
  entries: readonly CohortEntry[],
  rules: TalentFlagRules,
  s: TalentSignalSettings,
): Map<string, TalentFlag[]> {
  const out = new Map<string, TalentFlag[]>();
  const groups = new Map<string, CohortEntry[]>();
  for (const e of entries) {
    out.set(e.athleteId, []);
    const k = cohortKey(e, s);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  for (const group of groups.values()) {
    if (group.length < s.cohortMinSize) continue;
    const pHigh = quantile(
      group.map((e) => e.signal.signal),
      rules.lowerBoundPercentile / 100,
    );
    const progress = group.map((e) => e.signal.components.progress).filter((v): v is number => v !== null);
    const pFast = progress.length
      ? quantile(progress, 1 - rules.fastLearnerTopPercent / 100)
      : Number.POSITIVE_INFINITY;
    const offsets = group.map((e) => e.maturityOffset).filter((v): v is number => v !== null);
    const meanOffset = offsets.length ? mean(offsets) : null;
    for (const e of group) {
      const flags = out.get(e.athleteId)!;
      if (e.signal.lower >= pHigh) flags.push('high_signal');
      const p = e.signal.components.progress;
      if (
        p !== null &&
        e.trainingAgeYears !== null &&
        e.trainingAgeYears < rules.fastLearnerTrainingAgeYears &&
        p >= pFast
      )
        flags.push('fast_learner');
      if (
        meanOffset !== null &&
        e.maturityOffset !== null &&
        e.maturityOffset <= meanOffset - rules.lateDeveloperYears &&
        (e.signal.components.performance ?? 0) >= rules.lateDeveloperPercentile
      )
        flags.push('late_developer');
    }
  }
  return out;
}

/* ------------------------------- fairness ------------------------------- */

export interface MakeupItem {
  sex: string;
  districtId: string | null;
  relativeAgeQuarter: number | null;
  maturityCategory: string | null;
}

export type MakeupDimension = 'sex' | 'district' | 'relativeAgeQuarter' | 'maturity';

export interface MakeupRow {
  key: string;
  pool: number;
  poolShare: number;
  shortlist: number;
  shortlistShare: number;
  /** Shortlist share minus pool share, in percentage points. */
  gap: number;
}

const DIM: Record<MakeupDimension, (i: MakeupItem) => string> = {
  sex: (i) => i.sex,
  district: (i) => i.districtId ?? 'unknown',
  relativeAgeQuarter: (i) => (i.relativeAgeQuarter === null ? 'unknown' : `Q${i.relativeAgeQuarter}`),
  maturity: (i) => i.maturityCategory ?? 'unknown',
};

/** Make-up of a shortlist against its eligible pool by sex, district, relative-age quarter and maturity (FR-TAL-05). */
export function makeup(
  pool: readonly MakeupItem[],
  shortlist: readonly MakeupItem[],
): Record<MakeupDimension, MakeupRow[]> {
  const result = {} as Record<MakeupDimension, MakeupRow[]>;
  for (const dim of Object.keys(DIM) as MakeupDimension[]) {
    const count = (xs: readonly MakeupItem[]) => {
      const m = new Map<string, number>();
      for (const x of xs) m.set(DIM[dim](x), (m.get(DIM[dim](x)) ?? 0) + 1);
      return m;
    };
    const p = count(pool);
    const sl = count(shortlist);
    const keys = [...new Set([...p.keys(), ...sl.keys()])].sort();
    result[dim] = keys.map((key) => {
      const poolShare = pool.length ? ((p.get(key) ?? 0) / pool.length) * 100 : 0;
      const shortlistShare = shortlist.length ? ((sl.get(key) ?? 0) / shortlist.length) * 100 : 0;
      return {
        key,
        pool: p.get(key) ?? 0,
        poolShare: round1(poolShare),
        shortlist: sl.get(key) ?? 0,
        shortlistShare: round1(shortlistShare),
        gap: round1(shortlistShare - poolShare),
      };
    });
  }
  return result;
}

/* ----------------------------- selections ----------------------------- */

/** Codes that hide candidates' names (C-01, C-02 …) in an order that does not follow names or IDs. */
export function maskedCodes(ids: readonly string[], salt: string): Map<string, string> {
  const order = [...ids].sort(
    (a, b) => hash32(`${salt}:${a}`) - hash32(`${salt}:${b}`) || a.localeCompare(b),
  );
  const width = Math.max(2, String(order.length).length);
  return new Map(order.map((id, i) => [id, `C-${String(i + 1).padStart(width, '0')}`]));
}

/* ------------------------------- trials ------------------------------- */

export interface TrialTest {
  testCode: string;
  direction: Direction;
}

/**
 * A prospect's trial score: the mean percentile of their results against age and sex norms. Tests without a
 * norm at that age are left out; null when none can be scored.
 */
export function trialScore(
  results: Readonly<Record<string, number>>,
  tests: readonly TrialTest[],
  sex: string,
  ageYears: number,
  norms: readonly NormRow[],
): { score: number | null; percentiles: Record<string, number> } {
  const percentiles: Record<string, number> = {};
  for (const t of tests) {
    const v = results[t.testCode];
    if (v === undefined || !Number.isFinite(v)) continue;
    const n = normResult(norms, t.testCode, sex, ageYears, v, t.direction);
    if (n) percentiles[t.testCode] = n.percentile;
  }
  const ps = Object.values(percentiles);
  return { score: ps.length ? round1(mean(ps)) : null, percentiles };
}

/** Merit ranks, best score first; equal scores share a rank (1, 2, 2, 4). Unscored prospects get none. */
export function meritRanks(rows: readonly { id: string; score: number | null }[]): Map<string, number> {
  const scored = rows.filter((r) => r.score !== null).sort((a, b) => b.score! - a.score!);
  const out = new Map<string, number>();
  scored.forEach((r, i) => {
    const prev = scored[i - 1];
    out.set(r.id, prev && prev.score === r.score ? out.get(prev.id)! : i + 1);
  });
  return out;
}
