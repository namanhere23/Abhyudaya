import type { AttendanceStatus } from '../codes';
import type { VoiceReplyField } from '../schemas/training';
import { jaroWinkler } from '../text/similarity';
import { foldLatin, phoneticToken, transliterate } from '../text/transliterate';
import { markForReason } from './session-draft';

/**
 * Rule-based parser for spoken session logs in Hindi, Hinglish and English (PRD FR-TRN-08). It turns a
 * transcript into an editable draft; nothing is saved until the coach confirms. Business vocabulary
 * (session types, absence reasons, body areas, effort anchors) comes from reference data; only the
 * language itself — numbers, units and connecting words — is written here.
 */

/** `[code, English label, Hindi label]`, as in the reason-code reference lists. */
export type Labelled = readonly [string, string, string];

export interface VoiceVocabulary {
  sessionTypes: readonly Labelled[];
  absenceReasons: readonly Labelled[];
  bodyAreas: readonly Labelled[];
  /** Config `training.rpe_anchors`: `[value, English, Hindi]`. */
  rpeAnchors: readonly (readonly [number, string, string])[];
}

export interface RosterName {
  id: string;
  nameEn: string;
  nameHi?: string | null;
}

export interface DraftMark {
  athleteId: string;
  status: AttendanceStatus;
  /** Reason code when the reason is not itself a status (for example exams). */
  reason: string | null;
  heard: string;
}

export interface VoiceDraft {
  minutes: number | null;
  rpe: number | null;
  typeTags: string[];
  /** "Everyone came": the coach confirms the rest of the roster as present. */
  allPresent: boolean;
  presentCount: number | null;
  absentCount: number | null;
  marks: DraftMark[];
  injuries: { athleteId: string; bodyArea: string | null; heard: string }[];
  /** Names heard that match more than one athlete; the coach picks. */
  ambiguous: { heard: string; athleteIds: string[]; status?: AttendanceStatus; reason?: string | null }[];
  /** Which fields the parser filled, to highlight them in the draft. */
  filled: ('minutes' | 'rpe' | 'typeTags' | 'attendance' | 'injuries')[];
}

/* ------------------------------- normalising ------------------------------- */

/** Light fold for grammar words: keeps "sat" (7) and "sath" (60) apart, unlike the phonetic key. */
export function lite(word: string): string {
  // Punctuation first: "सात," would otherwise transliterate with a trailing vowel ("sata").
  return foldLatin(transliterate(word.replace(/[^\p{L}\p{M}\p{N}./]/gu, '')))
    .replace(/[^a-z0-9./]/g, '')
    .replace(/^[./]+|[./]+$/g, '')
    .replace(/aa+/g, 'a')
    .replace(/(ee|ii)+/g, 'i')
    .replace(/(oo|uu)+/g, 'u');
}

/** Consonant skeleton: "ghutna", "ghutne" and घुटना all give "gtn". */
const skeleton = (w: string): string => {
  const p = phoneticToken(w);
  return p ? p[0] + p.slice(1).replace(/[aeiou]/g, '') : '';
};

const words = (text: string): string[] =>
  text
    .split(/[\s:]+/)
    .map(lite)
    .filter(Boolean);

/** Short everyday words that must never be read as a name ("as" is not Asha). */
const STOP = new Set(
  [
    ...[
      'a',
      'an',
      'as',
      'at',
      'is',
      'in',
      'on',
      'of',
      'to',
      'the',
      'and',
      'or',
      'was',
      'were',
      'he',
      'she',
      'it',
    ],
    ...['ka', 'ki', 'ke', 'ko', 'se', 'me', 'men', 'hai', 'hain', 'tha', 'thi', 'aur', 'bhi', 'aaj', 'kal'],
  ].map(lite),
);

/* --------------------------------- numbers --------------------------------- */

const NUMBER_WORDS: Record<string, number> = {};
const addNumbers = (value: number, ...forms: string[]) =>
  forms.forEach((f) => (NUMBER_WORDS[lite(f)] = value));
addNumbers(1, 'one', 'ek', 'एक', 'a', 'an');
addNumbers(2, 'two', 'do', 'दो');
addNumbers(3, 'three', 'teen', 'tin', 'तीन');
addNumbers(4, 'four', 'char', 'chaar', 'चार');
addNumbers(5, 'five', 'panch', 'paanch', 'पाँच', 'पांच');
addNumbers(6, 'six', 'chhah', 'chhe', 'che', 'छह', 'छः');
addNumbers(7, 'seven', 'saat', 'सात');
addNumbers(8, 'eight', 'aath', 'आठ');
addNumbers(9, 'nine', 'nau', 'नौ');
addNumbers(10, 'ten', 'das', 'दस');
addNumbers(11, 'eleven', 'gyarah', 'ग्यारह');
addNumbers(12, 'twelve', 'barah', 'बारह');
addNumbers(13, 'thirteen', 'terah', 'तेरह');
addNumbers(14, 'fourteen', 'chaudah', 'चौदह');
addNumbers(15, 'fifteen', 'pandrah', 'पंद्रह', 'पन्द्रह');
addNumbers(16, 'sixteen', 'solah', 'सोलह');
addNumbers(17, 'seventeen', 'satrah', 'सत्रह');
addNumbers(18, 'eighteen', 'atharah', 'अठारह');
addNumbers(19, 'nineteen', 'unnis', 'उन्नीस');
addNumbers(20, 'twenty', 'bees', 'bis', 'बीस');
addNumbers(25, 'pachchis', 'pachis', 'पच्चीस');
addNumbers(30, 'thirty', 'tees', 'tis', 'तीस');
addNumbers(35, 'paintis', 'पैंतीस');
addNumbers(40, 'forty', 'chalis', 'chaalees', 'चालीस');
addNumbers(45, 'paintalis', 'पैंतालीस');
addNumbers(50, 'fifty', 'pachas', 'pachaas', 'पचास');
addNumbers(60, 'sixty', 'saath', 'sath', 'साठ');
addNumbers(70, 'seventy', 'sattar', 'सत्तर');
addNumbers(75, 'pachhattar', 'pachahattar', 'पचहत्तर');
addNumbers(80, 'eighty', 'assi', 'अस्सी');
addNumbers(90, 'ninety', 'nabbe', 'नब्बे');
addNumbers(100, 'hundred', 'sau', 'सौ');
/** Fractions used with hours: डेढ़ घंटा = 1½ h, ढाई घंटे = 2½ h, आधा घंटा = ½ h. */
const HOUR_FRACTIONS: Record<string, number> = {};
[
  [1.5, 'dedh', 'derh', 'डेढ़'],
  [2.5, 'dhai', 'dhaai', 'ढाई'],
  [0.5, 'adha', 'aadha', 'आधा', 'half'],
  [0.75, 'pauna', 'पौना'],
].forEach(([v, ...forms]) => (forms as string[]).forEach((f) => (HOUR_FRACTIONS[lite(f)] = v as number)));
const SAVA = new Set(['sava', 'sawa', 'सवा'].map(lite)); // + ¼
const SADHE = new Set(['sadhe', 'saadhe', 'साढ़े'].map(lite)); // + ½

/** A number at `i`: digits, "twenty five", or a single number word. */
function numberAt(ws: readonly string[], i: number): { value: number; len: number } | null {
  const w = ws[i];
  if (w === undefined) return null;
  if (/^\d+(\.\d+)?$/.test(w)) return { value: Number(w), len: 1 };
  const v = NUMBER_WORDS[w];
  if (v === undefined) return null;
  const next = ws[i + 1] !== undefined ? NUMBER_WORDS[ws[i + 1]!] : undefined;
  if (v >= 20 && v % 10 === 0 && next !== undefined && next < 10) return { value: v + next, len: 2 };
  return { value: v, len: 1 };
}

/** The number ending just before `end` (looking back up to three words), if any. */
function numberBefore(ws: readonly string[], end: number): number | null {
  for (let start = end - 1; start >= Math.max(0, end - 3); start--) {
    const n = numberAt(ws, start);
    if (n && start + n.len === end) return n.value;
  }
  return null;
}

/* ---------------------------------- units ---------------------------------- */

const set = (...forms: string[]) => new Set(forms.map(lite));
const HOUR = set('hour', 'hours', 'hr', 'hrs', 'ghanta', 'ghante', 'ghanton', 'घंटा', 'घंटे', 'घंटों');
const MINUTE = set('minute', 'minutes', 'min', 'mins', 'minat', 'minit', 'mint', 'मिनट');
const AND = set('and', 'aur', 'और', 'or');
const NEGATION = set('nahi', 'nahin', 'नहीं', 'not', "didn't", 'didnt', 'na', 'no');
const ARRIVED = set(
  'aaya',
  'aayi',
  'aaye',
  'aye',
  'ae',
  'ai',
  'aya',
  'आया',
  'आई',
  'आए',
  'आये',
  'came',
  'come',
  'attended',
);
const PRESENT = set('present', 'प्रेज़ेंट', 'प्रेजेंट', 'upasthit', 'उपस्थित', 'hazir', 'haazir', 'हाज़िर', 'हाजिर');
const ABSENT = set(
  'absent',
  'एब्सेंट',
  'ऐब्सेंट',
  'एब्सेन्ट',
  'anupasthit',
  'अनुपस्थित',
  'gairhazir',
  'गैरहाज़िर',
  'missing',
);
const COPULA = set('was', 'were', 'is', 'are');
const EVERYONE = set('sab', 'sabhi', 'सब', 'सभी', 'all', 'everyone', 'everybody');
const EFFORT = set('rpe', 'effort', 'intensity', 'mehnat', 'mehanat', 'मेहनत', 'level');
const SESSION_CONTEXT = set(
  ...['session', 'practice', 'training', 'workout', 'abhyas', 'अभ्यास', 'prashikshan', 'प्रशिक्षण'],
  ...['tha', 'thi', 'था', 'थी', 'was', 'rpe', 'effort', 'mehnat', 'मेहनत'],
);
const PEOPLE = set(
  'bachche',
  'bacche',
  'बच्चे',
  'log',
  'लोग',
  'khiladi',
  'खिलाड़ी',
  'athletes',
  'players',
  'kids',
  'students',
);
/** Built-in spoken forms of statuses that reference labels do not cover ("chot lagi", "bukhar"). */
const STATUS_WORDS: [AttendanceStatus, Set<string>][] = [
  ['injured', set('injured', 'injury', 'hurt', 'chot', 'चोट', 'ghayal', 'घायल')],
  ['sick', set('sick', 'ill', 'fever', 'bimar', 'बीमार', 'bukhar', 'बुखार')],
  ['leave', set('leave', 'chutti', 'chhutti', 'छुट्टी', 'avkash', 'अवकाश')],
  ['competition', set('competition', 'tournament', 'pratiyogita', 'प्रतियोगिता')],
  ['absent', ABSENT],
];

/** Duration of the session: an hour phrase plus any minutes right after it, or a minute phrase. */
function readMinutes(ws: readonly string[]): number | null {
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i]!;
    if (HOUR.has(w)) {
      let hours = numberBefore(ws, i);
      const prev = ws[i - 1] ?? '';
      if (HOUR_FRACTIONS[prev] !== undefined) hours = HOUR_FRACTIONS[prev]!;
      const prev2 = ws[i - 2] ?? '';
      if (SAVA.has(prev)) hours = 1.25; // "sava ghanta"
      if (hours !== null && SAVA.has(prev2)) hours += 0.25; // "sava do ghante"
      if (hours !== null && SADHE.has(prev2)) hours += 0.5;
      if (prev === 'an' || prev === 'a') hours = HOUR_FRACTIONS[ws[i - 2] ?? ''] ?? 1; // "half an hour", "an hour"
      if (hours === null) hours = 1; // "ghanta bhar", "the hour"
      let minutes = hours * 60;
      // "an hour and a half", "ek ghanta aur adha"; "1 hour 20 minutes"
      const after = ws.slice(i + 1, i + 5);
      if (AND.has(after[0] ?? '') && after.slice(1, 3).some((x) => HOUR_FRACTIONS[x] === 0.5)) minutes += 30;
      for (let j = i + 1; j < Math.min(ws.length, i + 5); j++)
        if (MINUTE.has(ws[j]!)) {
          const m = numberBefore(ws, j);
          if (m !== null) minutes += m;
          break;
        }
      return Math.round(minutes);
    }
    if (MINUTE.has(w)) {
      const m = numberBefore(ws, i);
      if (m !== null && m > 0 && m <= 600) return m;
    }
  }
  return null;
}

/** Effort 0–10: "RPE 7", "mehnat 6", "7 out of 10", "दस में से सात", or an anchor word in context. */
function readRpe(ws: readonly string[], vocab: VoiceVocabulary, hasDuration: boolean): number | null {
  const ok = (n: number | null) => (n !== null && n >= 0 && n <= 10 ? n : null);
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i]!;
    if (EFFORT.has(w)) {
      for (let j = i + 1; j <= i + 3; j++) {
        const n = numberAt(ws, j);
        if (n && ok(n.value) !== null) return n.value;
      }
      const before = numberBefore(ws, i);
      if (ok(before) !== null) return before;
    }
    // "7 out of 10", "7/10"
    if (/^\d+\/10$/.test(w)) return ok(Number(w.split('/')[0]));
    if (w === 'out' && ws[i + 1] === 'of' && (ws[i + 2] === '10' || ws[i + 2] === 'ten'))
      return ok(numberBefore(ws, i));
    // "das men se saat": 10 … se N
    if ((w === 'se' || w === 'से') && (ws[i - 2] === 'das' || ws[i - 2] === '10')) {
      const n = numberAt(ws, i + 1);
      if (n) return ok(n.value);
    }
  }
  // Anchor words ("hard", "easy") count only when the utterance is clearly about the session.
  if (!hasDuration && !ws.some((w) => SESSION_CONTEXT.has(w))) return null;
  const tokens = ws.map(phoneticToken);
  let best: { value: number; len: number } | null = null;
  for (const [value, en, hi] of vocab.rpeAnchors)
    for (const label of [en, hi]) {
      const key = label.split(/\s+/).map(phoneticToken).filter(Boolean);
      for (let i = 0; i + key.length <= tokens.length; i++)
        if (key.every((k, j) => tokens[i + j] === k) && (!best || key.length > best.len))
          best = { value, len: key.length };
    }
  return best?.value ?? null;
}

/* ---------------------------- vocabulary matching ---------------------------- */

const tokenMatches = (a: string, b: string): boolean =>
  a === b || (a.length >= 4 && b.length >= 4 && jaroWinkler(a, b) >= 0.9);

/** Codes whose English or Hindi label appears in the words (multi-word labels match in order). */
function labelsIn(ws: readonly string[], list: readonly Labelled[], loose = false): string[] {
  // English "chn" in technical terms is pronounced "kn" when dictated in Hindi script.
  const labelKey = (word: string) => phoneticToken(word.replace(/chn/gi, 'kn'));
  const tokens = ws.map(labelKey);
  const skel = ws.map(skeleton);
  const found: string[] = [];
  for (const [code, en, hi] of list)
    for (const label of [en, hi, code.replace(/_/g, ' ')]) {
      const key = label
        .toLowerCase()
        .split(/[\s/()]+/)
        .filter(Boolean);
      const kt = key.map(labelKey);
      const ks = key.map(skeleton);
      const hit = tokens.some((_, i) =>
        kt.every(
          (k, j) =>
            tokens[i + j] !== undefined &&
            (tokenMatches(tokens[i + j]!, k) || (loose && ks[j]!.length >= 3 && skel[i + j] === ks[j])),
        ),
      );
      if (hit && !found.includes(code)) found.push(code);
    }
  return found;
}

interface NameKey {
  id: string;
  first: string[];
  rest: string[];
}

function nameKeys(roster: readonly RosterName[]): NameKey[] {
  return roster.map((r) => {
    const forms = [r.nameEn, r.nameHi ?? '']
      .filter(Boolean)
      .map((n) => n.split(/\s+/).map(phoneticToken).filter(Boolean));
    return {
      id: r.id,
      first: forms.map((f) => f[0] ?? '').filter(Boolean),
      rest: forms.flatMap((f) => f.slice(1)),
    };
  });
}

/** Athletes named in a clause; a first name shared by several is resolved by a surname, else reported. */
function namesIn(
  ws: readonly string[],
  keys: readonly NameKey[],
  heard: string,
  ambiguous: VoiceDraft['ambiguous'],
): { ids: string[]; firstNameAt: number } {
  const tokens = ws.map(phoneticToken);
  const ids: string[] = [];
  let firstNameAt = ws.length;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.length < 2 || STOP.has(ws[i]!)) continue;
    const byFirst = keys.filter((k) => k.first.some((f) => tokenMatches(t, f)));
    if (!byFirst.length) continue;
    firstNameAt = Math.min(firstNameAt, i);
    const next = tokens[i + 1] ?? '';
    const bySurname = byFirst.filter((k) => k.rest.some((r) => tokenMatches(next, r)));
    const pick = bySurname.length ? bySurname : byFirst;
    if (pick.length === 1) {
      if (!ids.includes(pick[0]!.id)) ids.push(pick[0]!.id);
      if (bySurname.length) i++;
    } else if (!ambiguous.some((a) => a.heard === heard))
      ambiguous.push({ heard, athleteIds: pick.map((k) => k.id) });
  }
  return { ids, firstNameAt };
}

/** Match only the athlete name quoted by a transcript extractor against the current squad. */
export function resolveSpokenName(name: string, roster: readonly RosterName[]) {
  const [first, ...rest] = words(name).map(phoneticToken);
  if (!first || first.length < 2) return [];
  return nameKeys(roster)
    .filter(
      (key) =>
        key.first.some((word) => tokenMatches(first, word)) &&
        rest.every((part) => key.rest.some((word) => tokenMatches(part, word))),
    )
    .map((key) => key.id);
}

/** The status a clause states, from built-in spoken forms and the absence reason labels. */
function statusIn(
  ws: readonly string[],
  vocab: VoiceVocabulary,
): { status: AttendanceStatus; reason: string | null } | null {
  for (let i = 0; i < ws.length; i++)
    if (NEGATION.has(ws[i]!) && (ARRIVED.has(ws[i + 1] ?? '') || PRESENT.has(ws[i + 1] ?? '')))
      return { status: 'absent', reason: null };
  for (const [status, forms] of STATUS_WORDS)
    if (ws.some((w) => forms.has(w))) return { status, reason: null };
  const [code] = labelsIn(ws, vocab.absenceReasons);
  if (code) return markForReason(code);
  // "Asha aayi", "Mohit present": said explicitly, so it is not inherited from the clause before.
  if (ws.some((w) => ARRIVED.has(w) || PRESENT.has(w))) return { status: 'present', reason: null };
  return null;
}

/** Splits on sentence punctuation and "but"; spoken lists inside a clause are split later if needed. */
const clausesOf = (text: string): string[] =>
  text
    .split(/(?<!\d)\.(?!\d)|[,;!?।|\n]+|\b(?:lekin|but|magar)\b|लेकिन|मगर/i)
    .map((c) => c?.trim() ?? '')
    .filter(Boolean);

/* ---------------------------------- parse ---------------------------------- */

/** A number by itself answers only the quantity the coach was just asked about. */
export function numericVoiceReply(text: string, field?: VoiceReplyField): number | null {
  if (field !== 'rpe' && field !== 'minutes') return null;
  const tokens = words(text);
  const n = numberAt(tokens, 0);
  return n &&
    n.len === tokens.length &&
    Number.isInteger(n.value) &&
    n.value <= (field === 'rpe' ? 10 : 600) &&
    !/^\s*[-−]/.test(text)
    ? n.value
    : null;
}

export function parseVoiceLog(
  transcript: string,
  roster: readonly RosterName[],
  vocab: VoiceVocabulary,
  replyTo?: VoiceReplyField,
): VoiceDraft {
  const all = words(transcript);
  const keys = nameKeys(roster);
  const answer = numericVoiceReply(transcript, replyTo);
  const minutes = readMinutes(all) ?? (replyTo === 'minutes' ? answer : null);
  const draft: VoiceDraft = {
    minutes,
    rpe: readRpe(all, vocab, minutes !== null) ?? (replyTo === 'rpe' ? answer : null),
    typeTags: [],
    allPresent: false,
    presentCount: null,
    absentCount: null,
    marks: [],
    injuries: [],
    ambiguous: [],
    filled: [],
  };

  const mark = (athleteId: string, s: { status: AttendanceStatus; reason: string | null }, heard: string) => {
    const at = draft.marks.findIndex((m) => m.athleteId === athleteId);
    const m = { athleteId, status: s.status, reason: s.reason, heard };
    if (at >= 0) draft.marks[at] = m;
    else draft.marks.push(m);
  };

  let carry: string[] = [];
  let carryHeard = '';
  let orphan: { status: AttendanceStatus; reason: string | null } | null = null;
  const apply = (
    id: string,
    st: { status: AttendanceStatus; reason: string | null },
    heard: string,
    context: readonly string[],
  ) => {
    mark(id, st, heard);
    if (st.status !== 'injured' || draft.injuries.some((x) => x.athleteId === id)) return;
    const [area] = labelsIn(context, vocab.bodyAreas, true);
    draft.injuries.push({ athleteId: id, bodyArea: area ?? null, heard });
  };

  for (const clause of clausesOf(transcript)) {
    const ws = words(clause);
    // Counts: "25 bachche aaye", "3 nahi aaye", "3 absent", "sab aaye".
    for (let i = 0; i < ws.length; i++) {
      const n = numberAt(ws, i);
      const tail = ws.slice(i + (n?.len ?? 1), i + 4).filter((w) => !PEOPLE.has(w) && !COPULA.has(w));
      if (
        EVERYONE.has(ws[i]!) &&
        !ws.slice(0, i).some((w) => NEGATION.has(w)) &&
        (ARRIVED.has(tail[0] ?? '') || PRESENT.has(tail[0] ?? '')) &&
        !NEGATION.has(tail[1] ?? '')
      )
        draft.allPresent = true;
      if (!n || HOUR.has(tail[0] ?? '') || MINUTE.has(tail[0] ?? '')) continue;
      if ((NEGATION.has(tail[0] ?? '') && ARRIVED.has(tail[1] ?? '')) || ABSENT.has(tail[0] ?? ''))
        draft.absentCount = n.value;
      else if (ARRIVED.has(tail[0] ?? '') || PRESENT.has(tail[0] ?? '')) draft.presentCount = n.value;
    }

    const { ids, firstNameAt } = namesIn(ws, keys, clause, draft.ambiguous);
    // Dictation often omits commas between the session description and the first named athlete.
    for (const code of labelsIn(ws.slice(0, firstNameAt), vocab.sessionTypes))
      if (!draft.typeTags.includes(code)) draft.typeTags.push(code);
    const whole = statusIn(ws, vocab);
    if (whole) {
      const ambiguous = draft.ambiguous.find((entry) => entry.heard === clause);
      if (ambiguous && !ids.length) Object.assign(ambiguous, whole);
    }
    if (!ids.length) {
      // "3 nahi aaye: Ravi, Asha aur Pooja" — a status with no names applies to the names that follow.
      orphan = whole;
      if (whole && carry.length) {
        for (const id of carry) apply(id, whole, carryHeard, ws);
        carry = [];
      }
      continue;
    }
    // "Ravi absent aur Asha bimar": two statuses in one clause → split the list on "and".
    const parts = splitOnAnd(ws);
    const statuses = parts.map((p) => statusIn(p, vocab));
    const several = statuses.filter(Boolean).length > 1;
    let pendingIds: string[] = [...carry];
    parts.forEach((p, idx) => {
      const { ids: pIds } = namesIn(p, keys, clause, draft.ambiguous);
      const st = several ? statuses[idx] : whole;
      if (!st) {
        pendingIds.push(...pIds);
        return;
      }
      for (const id of [...pendingIds, ...pIds]) apply(id, st, clause.trim(), several ? p : ws);
      pendingIds = [];
    });
    carry = [];
    // "3 nahi aaye: Sunil, Kavya aur Ravi" / "Ravi bimar hai, Asha bhi": later name-only clauses inherit.
    const stated = several ? statuses.filter(Boolean).at(-1) : whole;
    if (stated) orphan = stated;
    if (pendingIds.length) {
      // "Ravi, Asha aur Pooja nahi aaye": names before the status arrive in earlier clauses.
      if (orphan) for (const id of pendingIds) apply(id, orphan, clause.trim(), ws);
      else {
        carry = pendingIds;
        carryHeard = clause.trim();
      }
    }
  }

  if (draft.minutes !== null) draft.filled.push('minutes');
  if (draft.rpe !== null) draft.filled.push('rpe');
  if (draft.typeTags.length) draft.filled.push('typeTags');
  if (draft.marks.length || draft.allPresent || draft.presentCount !== null || draft.absentCount !== null)
    draft.filled.push('attendance');
  if (draft.injuries.length) draft.filled.push('injuries');
  return draft;
}

function splitOnAnd(ws: readonly string[]): string[][] {
  const parts: string[][] = [[]];
  for (const w of ws) {
    if (AND.has(w)) parts.push([]);
    else parts[parts.length - 1]!.push(w);
  }
  return parts.filter((p) => p.length);
}
