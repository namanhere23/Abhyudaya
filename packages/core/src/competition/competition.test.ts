import { describe, expect, it } from 'vitest';
import {
  glicko2Update,
  matchRow,
  parsePerformance,
  parseResultSheet,
  parseSheetDate,
  percentileInGroup,
  ratePeriods,
  type MatchCandidate,
  type MatchConfig,
} from './index';

const ST = { tau: 0.5, initialRating: 1500, initialRd: 350, initialVolatility: 0.06 };

describe('Glicko-2', () => {
  it("reproduces Glickman's worked example", () => {
    const r = glicko2Update(
      { rating: 1500, rd: 200, volatility: 0.06 },
      [
        { opponent: { rating: 1400, rd: 30 }, score: 1 },
        { opponent: { rating: 1550, rd: 100 }, score: 0 },
        { opponent: { rating: 1700, rd: 300 }, score: 0 },
      ],
      ST,
    );
    expect(r.rating).toBeCloseTo(1464.06, 1);
    expect(r.rd).toBeCloseTo(151.52, 1);
    // Glickman prints σ′ = 0.05999 (rounded); the exact value is 0.0599960.
    expect(r.volatility).toBeCloseTo(0.059996, 6);
  });

  it('only widens the deviation in a period without games, up to the initial deviation', () => {
    const r = glicko2Update({ rating: 1600, rd: 100, volatility: 0.06 }, [], ST);
    expect(r.rating).toBe(1600);
    expect(r.rd).toBeCloseTo(Math.sqrt(100 ** 2 + (0.06 * 173.7178) ** 2), 6);
    expect(glicko2Update({ rating: 1500, rd: 349.9, volatility: 0.06 }, [], ST).rd).toBe(350);
  });

  it('rates period by period from each athlete’s own bouts', () => {
    const snaps = ratePeriods(
      [
        { athleteId: 'a', opponentId: 'b', outcome: 'win', date: '2026-01-10' },
        { athleteId: 'b', opponentId: 'a', outcome: 'loss', date: '2026-01-10' },
        { athleteId: 'a', opponentId: null, outcome: 'win', date: '2026-04-02' },
      ],
      ['2026-03-31', '2026-06-30'],
      ST,
    );
    const a = snaps.filter((s) => s.athleteId === 'a');
    const b = snaps.filter((s) => s.athleteId === 'b');
    expect(a.map((s) => s.bouts)).toEqual([1, 2]);
    expect(a[0]!.rating).toBeGreaterThan(1500);
    expect(b[0]!.rating).toBeLessThan(1500);
    expect(a[0]!.rating - 1500).toBeCloseTo(1500 - b[0]!.rating, 6); // symmetric first period
    expect(b[1]!.rating).toBe(b[0]!.rating); // no bout: same rating, wider deviation
    expect(b[1]!.rd).toBeGreaterThan(b[0]!.rd);
  });
});

describe('normalisation', () => {
  it('gives a mid-rank percentile oriented so faster is higher', () => {
    const times = [12.1, 12.5, 12.5, 13.0];
    expect(percentileInGroup(times, 12.1, 'lower')).toBe(87.5);
    expect(percentileInGroup(times, 12.5, 'lower')).toBe(50);
    expect(percentileInGroup(times, 13.0, 'lower')).toBe(12.5);
    expect(percentileInGroup([5.1, 5.6, 6.0], 6.0, 'higher')).toBeCloseTo(83.3, 1);
    expect(percentileInGroup([], 1, 'higher')).toBeNull();
  });
});

describe('result sheets', () => {
  it('reads performances and dates in the formats sheets use', () => {
    expect(parsePerformance('12.45')).toBe(12.45);
    expect(parsePerformance('1:02.33')).toBe(62.33);
    expect(parsePerformance('2:01:02')).toBe(7262);
    expect(parsePerformance('5,62 m')).toBe(5.62);
    expect(parsePerformance('DNF')).toBeNull();
    expect(parseSheetDate('03/07/2011')).toBe('2011-07-03');
    expect(parseSheetDate('2011-07-03')).toBe('2011-07-03');
    expect(parseSheetDate('31/13/2011')).toBeNull();
  });

  it('finds the header under a title and reads a CSV sheet', () => {
    const rows = parseResultSheet(
      [
        'Lucknow District Athletics Championship 2026',
        'Pos,Athlete Name,DOB,School,Event,Time,Medal',
        '1,Asha Verma,01-08-2011,Sports Hostel Lucknow,100 m,12.81,Gold',
        '2,Pooja Yadav,14/03/2011,GIC Lucknow,100 m,13.02,Silver',
        '3,Neha Singh,,GIC Lucknow,100 m,DNF,',
      ].join('\n'),
    );
    expect(rows).toEqual([
      {
        rowNo: 1,
        name: 'Asha Verma',
        dob: '2011-08-01',
        institution: 'Sports Hostel Lucknow',
        event: '100 m',
        performance: 12.81,
        rank: 1,
        medal: 'gold',
      },
      {
        rowNo: 2,
        name: 'Pooja Yadav',
        dob: '2011-03-14',
        institution: 'GIC Lucknow',
        event: '100 m',
        performance: 13.02,
        rank: 2,
        medal: 'silver',
      },
      {
        rowNo: 3,
        name: 'Neha Singh',
        dob: null,
        institution: 'GIC Lucknow',
        event: '100 m',
        performance: null,
        rank: 3,
        medal: null,
      },
    ]);
  });

  it('reads Hindi headers in a pipe table', () => {
    const rows = parseResultSheet(
      ['| स्थान | नाम | समय | पदक |', '| 1 | आशा वर्मा | 12.81 | स्वर्ण |'].join('\n'),
    );
    expect(rows[0]).toMatchObject({ name: 'आशा वर्मा', performance: 12.81, rank: 1, medal: 'gold' });
  });

  it('returns nothing when no column names a person', () => {
    expect(parseResultSheet('a,b\n1,2')).toEqual([]);
  });
});

describe('matching sheet rows to athletes', () => {
  const CFG: MatchConfig = {
    weights: { name: 0.6, dob: 0.3, institution: 0.1 },
    dobNearCredit: 0.7,
    minScore: 0.75,
  };
  const FIRST = [
    ['Asha', 'आशा'],
    ['Pooja', 'पूजा'],
    ['Neha', 'नेहा'],
    ['Kavya', 'काव्या'],
    ['Anjali', 'अंजलि'],
    ['Ravi', 'रवि'],
    ['Amit', 'अमित'],
    ['Sunil', 'सुनील'],
    ['Deepak', 'दीपक'],
    ['Priya', 'प्रिया'],
    ['Rahul', 'राहुल'],
    ['Kajal', 'काजल'],
    ['Sonu', 'सोनू'],
    ['Vikas', 'विकास'],
    ['Ritu', 'रितु'],
  ] as const;
  const LAST = [
    ['Verma', 'वर्मा'],
    ['Yadav', 'यादव'],
    ['Singh', 'सिंह'],
    ['Nishad', 'निषाद'],
    ['Gupta', 'गुप्ता'],
    ['Maurya', 'मौर्य'],
    ['Pal', 'पाल'],
    ['Kumar', 'कुमार'],
  ] as const;
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const candidates: MatchCandidate[] = [];
  for (let i = 0; i < FIRST.length; i++)
    for (let j = 0; j < LAST.length; j++) {
      const y = 2009 + Math.floor(rand() * 5);
      const m = 1 + Math.floor(rand() * 12);
      const d = 1 + Math.floor(rand() * 28);
      candidates.push({
        id: `a${i}-${j}`,
        humanId: `UP-${i}-${j}`,
        nameEn: `${FIRST[i]![0]} ${LAST[j]![0]}`,
        nameHi: `${FIRST[i]![1]} ${LAST[j]![1]}`,
        dateOfBirth: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        institutionName: rand() < 0.5 ? 'Sports Hostel Lucknow' : 'GIC Varanasi',
      });
    }

  it('names the right athlete from either script, with or without a birth date', () => {
    const asha = candidates.find((c) => c.nameEn === 'Asha Verma')!;
    expect(matchRow({ name: 'Asha Verma', dob: asha.dateOfBirth }, candidates, CFG)?.athleteId).toBe(asha.id);
    expect(matchRow({ name: 'आशा वर्मा', dob: asha.dateOfBirth }, candidates, CFG)?.athleteId).toBe(asha.id);
    expect(matchRow({ name: 'Verma Asha' }, candidates, CFG)?.athleteId).toBe(asha.id);
    expect(matchRow({ name: 'Zubair Khan', dob: '2011-01-01' }, candidates, CFG)).toBeNull();
  });

  it('is precise on 120 noisy rows: ≥ 98% of suggestions are right and ≥ 90% of rows get one', () => {
    let suggested = 0;
    let right = 0;
    const picks = candidates.filter((_, i) => i % 1 === 0).slice(0, 120);
    for (const [k, c] of picks.entries()) {
      const hindi = k % 3 === 0;
      const typo = k % 5 === 0;
      const name = hindi ? c.nameHi! : typo ? c.nameEn.replace(/a/, 'aa') : c.nameEn;
      const dob =
        k % 4 === 0
          ? null
          : k % 7 === 0
            ? `${c.dateOfBirth.slice(0, 8)}${String(Math.min(28, Number(c.dateOfBirth.slice(8)) + 1)).padStart(2, '0')}`
            : c.dateOfBirth;
      const m = matchRow({ name, dob, institution: c.institutionName }, candidates, CFG);
      if (m) {
        suggested++;
        if (m.athleteId === c.id) right++;
      }
    }
    expect(right / suggested).toBeGreaterThanOrEqual(0.98);
    expect(suggested / picks.length).toBeGreaterThanOrEqual(0.9);
  });
});
