import { describe, expect, it } from 'vitest';
import {
  attendanceStreak,
  distanceTo,
  eligibleForBoard,
  evaluate,
  factsUsed,
  improvementStreak,
  initialsName,
  levelFor,
  percentileRank,
  periodKey,
  personalRecords,
  rankEntries,
  validateCriteria,
  type Criteria,
} from './index';

describe('rule engine', () => {
  const facts = { 'metric.speed.score': 78, 'streak.improvement': 2, 'status.recovered': true, sport: 'ATH' };

  it('evaluates every operator, and a missing fact is never met', () => {
    const c = (op: string, value: unknown, fact = 'metric.speed.score') =>
      evaluate({ fact, op, value } as Criteria, facts);
    expect([c('>=', 78), c('>', 78), c('<=', 78), c('<', 80), c('==', 78), c('!=', 78)]).toEqual([
      true,
      false,
      true,
      true,
      true,
      false,
    ]);
    expect(c('between', [75, 80])).toBe(true);
    expect(c('between', [79, 90])).toBe(false);
    expect(c('in', ['ATH', 'HOC'], 'sport')).toBe(true);
    expect(c('==', true, 'status.recovered')).toBe(true);
    expect(c('>=', 1, 'pr.count')).toBe(false);
    expect(c('<', 1, 'pr.count')).toBe(false);
    expect(c('>=', '70')).toBe(false);
  });

  it('combines criteria with all, any and not', () => {
    const allOf: Criteria = {
      all: [
        { fact: 'metric.speed.score', op: '>=', value: 75 },
        { fact: 'streak.improvement', op: '>=', value: 3 },
      ],
    };
    expect(evaluate(allOf, facts)).toBe(false);
    expect(evaluate({ any: allOf.all }, facts)).toBe(true);
    expect(evaluate({ not: allOf }, facts)).toBe(true);
    expect(factsUsed({ not: allOf })).toEqual(['metric.speed.score', 'streak.improvement']);
  });

  it('reports malformed criteria', () => {
    expect(validateCriteria({ all: [{ fact: 'a', op: '>=', value: 1 }] })).toEqual([]);
    expect(validateCriteria({ fact: 'a', op: '=>', value: 1 })).toEqual(['criteria.op: unknown operator =>']);
    expect(validateCriteria({ any: [] })).toEqual(['criteria.any: expected a non-empty list']);
    expect(validateCriteria({ fact: 'a', op: 'between', value: 3 })).toEqual([
      'criteria.value: expected a list for between',
    ]);
  });

  it('keys awards so the same badge is not given twice in a period', () => {
    expect(periodKey('once', '2026-12-07', '04-01')).toBe('once');
    expect(periodKey('per_season', '2026-12-07', '04-01')).toBe('season:2026-04-01');
    expect(periodKey('per_season', '2027-02-10', '04-01')).toBe('season:2026-04-01');
    expect(periodKey('per_season', '2027-04-01', '04-01')).toBe('season:2027-04-01');
    expect(periodKey('per_cycle', '2026-12-07', '04-01', '2026-11-21')).toBe('cycle:2026-11-21');
    expect(periodKey('per_cycle', '2026-12-07', '04-01', null)).toBeNull();
  });
});

describe('records, levels and streaks', () => {
  it('detects personal records in the direction that counts, and a tie is not a record', () => {
    const rs = [
      { id: 'c', value: 8.4, on: '2026-03-01' },
      { id: 'a', value: 8.9, on: '2025-09-01' },
      { id: 'b', value: 8.6, on: '2026-01-01' },
      { id: 'd', value: 8.4, on: '2026-06-01' },
      { id: 'e', value: 8.7, on: '2026-09-01' },
    ];
    expect(personalRecords(rs, 'lower')).toEqual([
      { resultId: 'a', value: 8.9, previous: null, setOn: '2025-09-01' },
      { resultId: 'b', value: 8.6, previous: 8.9, setOn: '2026-01-01' },
      { resultId: 'c', value: 8.4, previous: 8.6, setOn: '2026-03-01' },
    ]);
    expect(personalRecords(rs, 'higher').map((p) => p.resultId)).toEqual(['a']);
  });

  it('finds the level and the progress to the next one', () => {
    const defs = [
      { level: 2, nameEn: 'Trainee', nameHi: 'प्रशिक्षु', minXp: 100 },
      { level: 1, nameEn: 'Rookie', nameHi: 'नवोदित', minXp: 0 },
      { level: 3, nameEn: 'Contender', nameHi: 'दावेदार', minXp: 250 },
    ];
    expect(levelFor(0, defs)).toMatchObject({ level: 1, nextMinXp: 100, progress: 0 });
    expect(levelFor(175, defs)).toMatchObject({ level: 2, nextNameEn: 'Contender', progress: 0.5 });
    expect(levelFor(100, defs).level).toBe(2);
    expect(levelFor(9000, defs)).toMatchObject({ level: 3, nextMinXp: null, progress: 1 });
  });

  it('counts improvement and attendance streaks', () => {
    expect(improvementStreak([0.2, 0.1, -0.3, 0.05, 0.4, 0], 0)).toEqual({ current: 3, best: 3 });
    expect(improvementStreak([0.2, -0.1], 0)).toEqual({ current: 0, best: 1 });
    expect(
      attendanceStreak(['present', 'present', 'absent', 'present', 'sick', 'present', 'competition']),
    ).toEqual({
      current: 2,
      best: 2,
    });
    expect(attendanceStreak(['present', 'present', 'present', 'unexplained'])).toEqual({
      current: 0,
      best: 3,
    });
  });
});

describe('leaderboards and insights', () => {
  const board = { sportId: 's1', ageCategory: 'U16', sex: 'F' };

  it('admits only the same sport, age category and sex, and only valid, verified results', () => {
    const ok = { ...board, status: 'valid' as const, verification: 'verified' };
    expect(eligibleForBoard(ok, board, true)).toBe(true);
    expect(eligibleForBoard({ ...ok, ageCategory: 'U18' }, board, true)).toBe(false);
    expect(eligibleForBoard({ ...ok, sex: 'M' }, board, true)).toBe(false);
    expect(eligibleForBoard({ ...ok, sportId: 's2' }, board, true)).toBe(false);
    expect(eligibleForBoard({ ...ok, status: 'invalid' }, board, true)).toBe(false);
    expect(eligibleForBoard({ ...ok, superseded: true }, board, true)).toBe(false);
    expect(eligibleForBoard({ ...ok, verification: 'unverified' }, board, true)).toBe(false);
    expect(eligibleForBoard({ ...ok, verification: 'unverified' }, board, false)).toBe(true);
    expect(eligibleForBoard({ ...ok, verification: 'unverified', exceptional: true }, board, false)).toBe(
      false,
    );
    expect(eligibleForBoard(board, board, true)).toBe(true);
  });

  it('shares ranks between equal values', () => {
    const ranked = rankEntries(
      [
        { id: 'a', value: 8.2 },
        { id: 'b', value: 7.9 },
        { id: 'c', value: 8.2 },
        { id: 'd', value: 8.5 },
      ],
      'lower',
    );
    expect(ranked.map((r) => [r.entry.id, r.rank, r.tied])).toEqual([
      ['b', 1, false],
      ['a', 2, true],
      ['c', 2, true],
      ['d', 4, false],
    ]);
    expect(rankEntries([{ value: 70.004 }, { value: 70.001 }], 'higher').map((r) => r.rank)).toEqual([1, 1]);
  });

  it('shows first names with initials, a percentile within the category and the gap to a target', () => {
    expect(initialsName('Asha Verma')).toBe('Asha V.');
    expect(initialsName('  Ravi  Kumar Singh ')).toBe('Ravi K. S.');
    expect(initialsName('आशा वर्मा')).toBe('आशा व.');
    expect(initialsName('Asha')).toBe('Asha');
    expect(percentileRank(8.0, [8.5, 8.0, 7.5, 9.0], 'lower')).toBe(62.5);
    expect(percentileRank(8.0, [], 'lower')).toBeNull();
    expect(distanceTo(8.1, 7.2, 'lower', 2)).toEqual({ gap: 0.9, reached: false });
    expect(distanceTo(212, 220, 'higher', 0)).toEqual({ gap: 8, reached: false });
    expect(distanceTo(7.1, 7.2, 'lower', 2)).toEqual({ gap: 0, reached: true });
  });
});
