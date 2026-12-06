import { describe, expect, it } from 'vitest';
import en from '../locales/en.json';
import hi from '../locales/hi.json';
import { flatten, placeholders, translate } from './index';

describe('i18n bundles', () => {
  const fe = flatten(en);
  const fh = flatten(hi);

  it('have identical key sets in English and Hindi', () => {
    expect(Object.keys(fh).sort()).toEqual(Object.keys(fe).sort());
  });

  it('use the same placeholders in both languages', () => {
    for (const key of Object.keys(fe)) {
      expect(placeholders(fh[key]!), key).toEqual(placeholders(fe[key]!));
    }
  });

  it('have no empty strings', () => {
    for (const [k, v] of [...Object.entries(fe), ...Object.entries(fh)]) expect(v.trim(), k).not.toBe('');
  });

  it('translates with interpolation, plurals and fallback', () => {
    expect(translate('hi', 'status.stalled')).toBe('प्रगति रुकी');
    expect(translate('en', 'offline.banner', { count: 12 })).toBe('Offline: 12 changes will sync');
    expect(translate('en', 'common.items', { count: 1 })).toBe('1 item');
    expect(translate('en', 'common.items', { count: 3 })).toBe('3 items');
    expect(translate('hi', 'missing.key')).toBe('missing.key');
  });
});
