import { describe, expect, it } from 'vitest';
import { hasDevanagari, phoneticKey, searchText, transliterate } from './transliterate';
import { jaroWinkler, nameSimilarity } from './similarity';

describe('transliteration', () => {
  it('transliterates common names with schwa deletion', () => {
    expect(transliterate('राम')).toBe('raam');
    expect(transliterate('आशा')).toBe('aashaa');
    expect(transliterate('सुनीता देवी')).toBe('suneetaa devee');
    expect(transliterate('कृष्ण')).toBe('krishn');
    expect(hasDevanagari('Asha')).toBe(false);
  });

  it('gives the same phonetic key across scripts and spellings', () => {
    expect(phoneticKey('आशा')).toBe(phoneticKey('Asha'));
    expect(phoneticKey('Aasha')).toBe(phoneticKey('Asha'));
    expect(phoneticKey('सुनीता')).toBe(phoneticKey('Sunita'));
    expect(phoneticKey('Mohd. Wasim')).toBe(phoneticKey('Mohd Vasim'));
    expect(phoneticKey('Pooja')).toBe(phoneticKey('Puja'));
    expect(searchText('  Āsha  Kumari ')).toBe('asha kumari');
  });
});

describe('similarity', () => {
  it('scores Jaro-Winkler reference pairs', () => {
    expect(jaroWinkler('martha', 'marhta')).toBeCloseTo(0.961, 3);
    expect(jaroWinkler('abc', 'xyz')).toBe(0);
  });

  it('matches names across scripts and token order', () => {
    expect(nameSimilarity('राम कुमार', 'Kumar Ram')).toBeGreaterThan(0.95);
    expect(nameSimilarity('Asha Verma', 'आशा वर्मा')).toBeGreaterThan(0.9);
    expect(nameSimilarity('Asha Verma', 'Rakesh Yadav')).toBeLessThan(0.7);
  });
});

describe('normalizeIndianMobile', () => {
  it('accepts the ways people type a mobile number and rejects the rest', async () => {
    const { normalizeIndianMobile } = await import('./phone');
    const { loginPhoneSchema } = await import('../schemas/auth');
    for (const [input, out] of [
      ['9876543210', '9876543210'],
      [' +91 98765-43210 ', '9876543210'],
      ['09876543210', '9876543210'],
      ['5876543210', null],
      ['98765', null],
      ['98765432101', null],
    ] as const) {
      expect(normalizeIndianMobile(input), input).toBe(out);
      const parsed = loginPhoneSchema.safeParse(input);
      expect(parsed.success ? parsed.data : null, input).toBe(out);
    }
  });
});
