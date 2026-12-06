/**
 * Devanagari → Latin transliteration (simplified ISO-15919 without diacritics) and a phonetic key that
 * folds common spelling variants, so "आशा", "Asha" and "Aasha" match (PRD FR-REG-01/03, §19.1 search).
 */

const VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai',
  'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऍ': 'e',
};

const MATRAS: Record<string, string> = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o',
  'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
};

const CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'य़': 'y',
};

const NUKTA = '़';
const VIRAMA = '्';
const SIGNS: Record<string, string> = { 'ं': 'n', 'ँ': 'n', 'ः': 'h' };
const DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

export const hasDevanagari = (s: string): boolean => /[ऀ-ॿ]/.test(s);

/** Transliterates one word with final-schwa deletion ("राम" → "ram", "आशा" → "aashaa"). */
function transliterateWord(word: string): string {
  const chars = Array.from(word.normalize('NFC'));
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i]!;
    if (chars[i + 1] === NUKTA && CONSONANTS[ch + NUKTA]) {
      ch = ch + NUKTA;
      i++;
    }
    if (CONSONANTS[ch] !== undefined) {
      out += CONSONANTS[ch];
      const next = chars[i + 1];
      if (next === VIRAMA) {
        i++;
      } else if (next !== undefined && MATRAS[next] !== undefined) {
        out += MATRAS[next];
        i++;
      } else if (i + 1 < chars.length) {
        out += 'a'; // inherent vowel (dropped at word end: schwa deletion)
      }
    } else if (VOWELS[ch] !== undefined) {
      out += VOWELS[ch];
    } else if (SIGNS[ch] !== undefined) {
      out += SIGNS[ch];
    } else if (DIGITS[ch] !== undefined) {
      out += DIGITS[ch];
    } else if (MATRAS[ch] !== undefined) {
      out += MATRAS[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

export function transliterate(text: string): string {
  if (!hasDevanagari(text)) return text;
  return text
    .split(/(\s+)/)
    .map((part) => (/\s+/.test(part) ? part : transliterateWord(part)))
    .join('');
}

/** Removes Latin diacritics and lower-cases. */
export function foldLatin(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const FOLDS: [RegExp, string][] = [
  [/[^a-z ]/g, ''],
  [/aa+/g, 'a'],
  [/(ee|ii|ie|ey)/g, 'i'],
  [/(oo|uu|ou)/g, 'u'],
  [/w/g, 'v'],
  [/(ph|f)/g, 'f'],
  [/z/g, 'j'],
  [/q/g, 'k'],
  [/(ck|c(?!h))/g, 'k'],
  [/(sh|shh)/g, 's'],
  [/chh?/g, 'c'],
  [/([bdgjkpt])h/g, '$1'],
  [/y\b/g, 'i'],
  [/(.)\1+/g, '$1'],
  [/a\b/g, ''], // trailing schwa: "rama" ≈ "ram", "asha" ≈ "ash"
];

/** Phonetic key for one token. */
export function phoneticToken(token: string): string {
  let s = foldLatin(transliterate(token));
  for (const [re, rep] of FOLDS) s = s.replace(re, rep);
  return s.trim();
}

/** Phonetic key for a full name: tokens folded and joined by a space (order preserved). */
export function phoneticKey(name: string): string {
  return transliterate(name)
    .split(/[\s.,'-]+/)
    .filter(Boolean)
    .map(phoneticToken)
    .filter(Boolean)
    .join(' ');
}

/** Normalised searchable text (Latin, lower-case, no diacritics) for either script. */
export function searchText(name: string): string {
  return foldLatin(transliterate(name)).replace(/\s+/g, ' ').trim();
}
