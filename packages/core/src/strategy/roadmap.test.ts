import { describe, expect, it } from 'vitest';
import { distributeMedalGoal, matchMeets, readGoal, roadmapDates, roadmapFocus } from './roadmap';

describe('conversation context', () => {
  it('allocates verified and registered entrants before proposing a search for others', () => {
    const groups = [
      { cap: 3, registered: 1, verified: 1 },
      { cap: 3, registered: 4, verified: 2 },
    ];
    expect(distributeMedalGoal(4, groups).map((g) => g.aim)).toEqual([1, 3]);
    expect(distributeMedalGoal(10, groups).map((g) => g.aim)).toEqual([3, 3]);
  });
  it('reads numbers expressed as words, Hindi digits and follow-up targets', () => {
    for (const input of ['five medals', 'पाँच पदक', '५ पदक', 'make it 5', '5'])
      expect(readGoal(input)).toEqual({ target: 5, invalid: false });
    for (const input of ['5 or 10 medals', '1.5 medals', '0 medals', '1001 medals', '-3 medals'])
      expect(readGoal(input).invalid).toBe(true);
    expect(readGoal('100 m final in 2027').target).toBeUndefined();
    expect(readGoal('add two more medals', 5)).toEqual({ target: 7, invalid: false });
    expect(readGoal('reduce by 2', 5)).toEqual({ target: 3, invalid: false });
  });
  it('retains ambiguous editions and does not substitute a different meet', () => {
    const meets = ['State Games', 'State Games', 'Winter Cup'].map((name, i) => ({
      id: String(i),
      name,
      nameHi: null,
    }));
    expect(matchMeets('How can I win the State Games?', meets)).toHaveLength(2);
    expect(matchMeets('Spring Trophy', meets)).toEqual([]);
    expect(roadmapFocus('Who should train with whom?')).toBe('coaches');
  });
  it('keeps checkpoints between today and competition day', () => {
    expect(roadmapDates('2027-01-01', '2027-01-01')).toEqual([{ key: 'compete', on: '2027-01-01' }]);
    const dates = roadmapDates('2027-01-01', '2027-01-10').map((x) => x.on);
    expect(dates).toEqual(['2027-01-01', '2027-01-04', '2027-01-07', '2027-01-09', '2027-01-10']);
  });
});
