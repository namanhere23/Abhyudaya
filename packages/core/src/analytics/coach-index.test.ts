import { describe, expect, it } from 'vitest';
import {
  descriptiveSummary,
  feedbackAggregate,
  fitCoachIndex,
  funnelLimits,
  intervalZ,
  monthsBetween,
  recentPeriodEnds,
  scheduledSessions,
  type CoachObservation,
} from './coach-index';
import { seededRandom } from './talent';

const opts = { interval: 0.8, probabilityThreshold: 0.9, eligible: () => true };

/** Simulated coaches: true effects u ~ N(0, tau²), institutions v ~ N(0, 0.15²), noise σ = 1, one covariate. */
function simulate(seed: number, sizes: number[], tau = 0.35) {
  const rng = seededRandom(seed);
  const truth = new Map<string, number>();
  const instEffect = Array.from({ length: 8 }, () => rng.normal() * 0.15);
  const obs: CoachObservation[] = [];
  sizes.forEach((n, j) => {
    const key = `c${j}`;
    const u = rng.normal() * tau;
    truth.set(key, u);
    const inst = j % 8;
    for (let i = 0; i < n; i++) {
      const baseline = rng.normal();
      obs.push({
        athleteId: `${key}-a${i}`,
        coachKey: key,
        institutionId: `i${inst}`,
        c: 0.1 + 0.3 * baseline + u + instEffect[inst]! + rng.normal(),
        x: { baseline },
      });
    }
  });
  return { obs, truth };
}

describe('descriptive summary (FR-ANL-07)', () => {
  it('weights by exposure and widens the interval for few or unevenly exposed athletes', () => {
    const even = descriptiveSummary(
      [0.2, 0.4, 0.6, 0.8].map((c) => ({ c, exposureMonths: 6 })),
      0.8,
    );
    expect(even.estimate).toBeCloseTo(0.5, 10);
    expect(even.n).toBe(4);
    const skewed = descriptiveSummary(
      [0.2, 0.4, 0.6, 0.8].map((c, i) => ({ c, exposureMonths: i === 3 ? 18 : 2 })),
      0.8,
    );
    expect(skewed.estimate!).toBeGreaterThan(0.6);
    expect(skewed.upper! - skewed.lower!).toBeGreaterThan(even.upper! - even.lower!);
    expect(descriptiveSummary([{ c: 0.3, exposureMonths: 4 }], 0.8)).toMatchObject({ n: 1, lower: null });
    expect(descriptiveSummary([], 0.8).estimate).toBeNull();
  });
});

describe('Coach Development Index (PRD §15.8)', () => {
  it('pulls small squads towards the average more than large ones', () => {
    // Same raw excess (+0.8) for a 3-athlete and a 30-athlete coach among average peers.
    const rng = seededRandom(7);
    const obs: CoachObservation[] = [];
    const add = (key: string, n: number, shift: number) => {
      for (let i = 0; i < n; i++)
        obs.push({
          athleteId: `${key}${i}`,
          coachKey: key,
          institutionId: `i-${key}`,
          c: shift + rng.normal() * 0.6,
          x: {},
        });
    };
    for (let j = 0; j < 20; j++) add(`peer${j}`, 12, rng.normal() * 0.2);
    add('small', 3, 0.8);
    add('large', 30, 0.8);
    const fit = fitCoachIndex(obs, opts);
    const small = fit.effects.find((e) => e.coachKey === 'small')!;
    const large = fit.effects.find((e) => e.coachKey === 'large')!;
    expect(fit.converged).toBe(true);
    expect(Math.abs(small.estimate)).toBeLessThan(Math.abs(small.adjustedMean));
    expect(small.estimate / small.adjustedMean).toBeLessThan(large.estimate / large.adjustedMean);
    expect(small.sd).toBeGreaterThan(large.sd);
    expect(large.category).toBe('above');
    expect(small.category).not.toBe('above');
  });

  it('gives categories only at the probability threshold, and "insufficient" when not eligible', () => {
    const { obs } = simulate(
      11,
      Array.from({ length: 30 }, () => 15),
      0.5,
    );
    const fit = fitCoachIndex(obs, { ...opts, eligible: (k) => k !== 'c0' });
    for (const e of fit.effects) {
      if (e.coachKey === 'c0') expect(e.category).toBe('insufficient');
      else if (e.category === 'above') expect(e.probabilityAbove).toBeGreaterThanOrEqual(0.9);
      else if (e.category === 'below') expect(1 - e.probabilityAbove).toBeGreaterThanOrEqual(0.9);
      else if (!e.influenceFlipped)
        expect(Math.max(e.probabilityAbove, 1 - e.probabilityAbove)).toBeLessThan(0.9);
    }
    expect(fit.effects.some((e) => e.category === 'above')).toBe(true);
    expect(fit.effects.some((e) => e.category === 'below')).toBe(true);
    expect(fit.covariates).toEqual(['baseline']);
    expect(fit.beta.baseline).toBeGreaterThan(0);
  });

  it('shows a category that one athlete decides as "As expected"', () => {
    const rng = seededRandom(3);
    const obs: CoachObservation[] = [];
    for (let j = 0; j < 25; j++) {
      const u = rng.normal() * 0.3;
      for (let i = 0; i < 10; i++)
        obs.push({
          athleteId: `p${j}-${i}`,
          coachKey: `p${j}`,
          institutionId: `i${j}`,
          c: u + rng.normal() * 0.5,
          x: {},
        });
    }
    // Nine average athletes and one outlier make this coach look above expected.
    for (let i = 0; i < 9; i++)
      obs.push({
        athleteId: `o${i}`,
        coachKey: 'outlier',
        institutionId: 'io',
        c: 0.05 + rng.normal() * 0.05,
        x: {},
      });
    obs.push({ athleteId: 'o9', coachKey: 'outlier', institutionId: 'io', c: 3, x: {} });
    const withFlag = fitCoachIndex(obs, opts).effects.find((e) => e.coachKey === 'outlier')!;
    expect(withFlag.probabilityAbove).toBeGreaterThanOrEqual(0.9);
    expect(withFlag.influenceFlipped).toBe(true);
    expect(withFlag.category).toBe('as_expected');
  });

  it('80% intervals cover the true coach effect about 80% of the time', () => {
    let covered = 0;
    let total = 0;
    for (let rep = 0; rep < 12; rep++) {
      const sizes = Array.from({ length: 40 }, (_, j) => 4 + ((j * 7 + rep) % 27));
      const { obs, truth } = simulate(1000 + rep, sizes);
      const fit = fitCoachIndex(obs, opts);
      for (const e of fit.effects) {
        const u = truth.get(e.coachKey)!;
        total++;
        if (u >= e.lower && u <= e.upper) covered++;
      }
    }
    const coverage = covered / total;
    expect(coverage).toBeGreaterThan(0.74);
    expect(coverage).toBeLessThan(0.87);
  });

  it('is deterministic for the same inputs', () => {
    const { obs } = simulate(5, [8, 9, 10, 11, 12, 13]);
    expect(fitCoachIndex(obs, opts)).toEqual(fitCoachIndex(obs, opts));
  });
});

describe('funnel, survey and periods', () => {
  it('draws funnel limits that narrow with squad size', () => {
    const f = funnelLimits(0, 1, 4, 9, [0.8, 0.95]);
    expect(f.map((x) => x.n)).toEqual([4, 5, 6, 7, 8, 9]);
    expect(f[0]!.limits['0.95']!.upper).toBeCloseTo(intervalZ(0.95) / 2, 10);
    expect(f[5]!.limits['0.8']!.upper).toBeLessThan(f[0]!.limits['0.8']!.upper);
    expect(f[0]!.limits['0.8']!.lower).toBeCloseTo(-f[0]!.limits['0.8']!.upper, 10);
  });

  it('hides survey results below the minimum number of responses', () => {
    const answers: Record<string, number>[] = [
      { explains: 4, safe: 5 },
      { explains: 2, safe: 5 },
      { explains: 5, safe: 4 },
      { explains: 4 },
    ];
    expect(feedbackAggregate(answers, ['explains', 'safe'], 5)).toEqual({ n: 4, hidden: true, items: [] });
    const shown = feedbackAggregate([...answers, { explains: 5, safe: 3 }], ['explains', 'safe'], 5);
    expect(shown.hidden).toBe(false);
    expect(shown.items[0]).toEqual({ code: 'explains', mean: 4, distribution: [0, 1, 0, 2, 2] });
    expect(shown.items[1]!.distribution).toEqual([0, 0, 1, 1, 2]);
  });

  it('finds the latest review period ends and counts months', () => {
    const ends = ['03-31', '06-30', '09-30', '12-31'];
    expect(recentPeriodEnds('2026-12-07', ends, 3)).toEqual(['2026-09-30', '2026-06-30', '2026-03-31']);
    expect(recentPeriodEnds('2026-01-05', ends, 2)).toEqual(['2025-12-31', '2025-09-30']);
    expect(recentPeriodEnds('2026-12-31', ['03-31', '09-30'], 2)).toEqual(['2026-09-30', '2026-03-31']);
    expect(monthsBetween('2026-01-01', '2026-07-02')).toBeCloseTo(5.98, 1);
    expect(monthsBetween('2026-07-02', '2026-01-01')).toBe(0);
    // 2026-12-07 is a Monday: (Mon 30 Nov, Mon 7 Dec] holds Tue–Sun and Monday 7 Dec.
    expect(
      scheduledSessions([{ weekday: 1 }, { weekday: 3 }, { weekday: 3 }], '2026-11-30', '2026-12-07'),
    ).toBe(3);
    expect(scheduledSessions([], '2026-11-30', '2026-12-07')).toBe(0);
  });
});
