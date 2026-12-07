import { describe, expect, it } from 'vitest';
import { checkGrounding, countWords, limitWords, numbersIn, pseudonymiser } from './index';

describe('pseudonymiser', () => {
  const p = pseudonymiser([
    { kind: 'athlete', value: 'Asha Verma' },
    { kind: 'athlete', value: 'आशा वर्मा' },
    { kind: 'coach', value: 'Ravi Kumar' },
    { kind: 'coach', value: 'Meena Singh' },
    { kind: 'institution', value: 'Lucknow Sports Hostel' },
    { kind: 'guardian', value: null },
  ]);

  it('hides names, given names, IDs, phones and emails, and restores them', () => {
    const text =
      'Asha Verma (UPA-26-000123-7) trains with Ravi Kumar and Meena Singh at Lucknow Sports Hostel. ' +
      'Asha can be reached on +91 98765 43210 or asha@example.org. आशा वर्मा ने सुधार किया।';
    const hidden = p.hide(text);
    for (const leak of ['Asha', 'Verma', 'Ravi', 'Meena', 'Lucknow', '98765', 'UPA-26', 'example.org', 'आशा'])
      expect(hidden).not.toContain(leak);
    expect(hidden).toContain('[ATHLETE] ([ID])');
    expect(hidden).toContain('[COACH] and [COACH_B]');
    expect(hidden).toContain('[ATHLETE_B] ने');
    expect(p.restore(hidden)).toBe(text.replace('Asha can', 'Asha Verma can'));
  });

  it('hides every string inside a facts object without touching numbers', () => {
    const facts = {
      name: 'Asha Verma',
      coach: { name: 'Ravi Kumar' },
      results: [{ test: '30 m sprint', value: 4.61 }],
    };
    expect(p.hideDeep(facts)).toEqual({
      name: '[ATHLETE]',
      coach: { name: '[COACH]' },
      results: [{ test: '30 m sprint', value: 4.61 }],
    });
  });
});

describe('grounding check', () => {
  const facts = {
    period: '2026-11',
    attendance: { rate: 0.824, sessions: 17 },
    metrics: [{ name: 'Speed', score: 61.26, change: -1.5 }],
    athletes: 12345,
  };

  it('accepts numbers taken from the facts, as percentages, rounded, unsigned or grouped', () => {
    const text =
      '[ATHLETE] attended 82% of 17 sessions in November 2026; Speed is 61.3, down 1.5. Out of 12,345.';
    expect(checkGrounding(text, facts)).toEqual({ grounded: true, unsupported: [] });
    expect(checkGrounding('१७ सत्रों में ८२% उपस्थिति', facts).grounded).toBe(true);
  });

  it('catches an altered or invented number', () => {
    expect(checkGrounding('[ATHLETE] attended 85% of 17 sessions.', facts)).toEqual({
      grounded: false,
      unsupported: ['85'],
    });
    expect(checkGrounding('Speed rose by 4.2 points.', facts).unsupported).toEqual(['4.2']);
  });

  it('reads numbers with grouping, decimals and Devanagari digits, ignoring tokens', () => {
    expect(numbersIn('[COACH_B] has 1,23,456 and ४.५, then 7.').map((n) => n.value)).toEqual([
      123456, 4.5, 7,
    ]);
  });
});

describe('word limit', () => {
  it('counts words and cuts at the last full sentence that fits', () => {
    const text = 'One two three. Four five six. Seven eight nine ten.';
    expect(countWords(text)).toBe(10);
    expect(limitWords(text, 7)).toBe('One two three. Four five six.');
    expect(limitWords(text, 2)).toBe('One two…');
    expect(limitWords(text, 20)).toBe(text);
    expect(limitWords('पहला वाक्य। दूसरा वाक्य यहाँ।', 3)).toBe('पहला वाक्य।');
  });
});
