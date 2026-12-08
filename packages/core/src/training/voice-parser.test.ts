import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  parseVoiceLog,
  type Labelled,
  type RosterName,
  type VoiceDraft,
  type VoiceVocabulary,
} from './voice-parser';

// The real reference vocabulary, so the parser is tested against the labels coaches will see.
const seed = (f: string) =>
  JSON.parse(
    readFileSync(fileURLToPath(new URL(`../../../db/seeds/reference/${f}`, import.meta.url)), 'utf8'),
  );
const codes = seed('rules.json').reasonCodes as Record<string, Labelled[]>;
const anchors = (seed('config.json').settings as { key: string; value: unknown }[]).find(
  (s) => s.key === 'training.rpe_anchors',
)!.value as [number, string, string][];
const VOCAB: VoiceVocabulary = {
  sessionTypes: codes.session_type!,
  absenceReasons: codes.absence_reason!,
  bodyAreas: codes.body_area!,
  rpeAnchors: anchors,
};

const ROSTER: RosterName[] = [
  { id: 'ravi', nameEn: 'Ravi Kumar', nameHi: 'रवि कुमार' },
  { id: 'asha', nameEn: 'Asha Verma', nameHi: 'आशा वर्मा' },
  { id: 'pooja-y', nameEn: 'Pooja Yadav', nameHi: 'पूजा यादव' },
  { id: 'pooja-s', nameEn: 'Pooja Singh', nameHi: 'पूजा सिंह' },
  { id: 'mohit', nameEn: 'Mohit Sharma', nameHi: 'मोहित शर्मा' },
  { id: 'sunil', nameEn: 'Sunil Pal', nameHi: 'सुनील पाल' },
  { id: 'kavya', nameEn: 'Kavya Singh', nameHi: 'काव्या सिंह' },
];

interface Expected {
  minutes?: number | null;
  rpe?: number | null;
  typeTags?: string[];
  marks?: Record<string, string>;
  injuries?: Record<string, string | null>;
  presentCount?: number | null;
  absentCount?: number | null;
  allPresent?: boolean;
}

/** Utterances as coaches say them: Devanagari (as a speech engine writes Hindi), Hinglish, English. */
const FIXTURES: [string, Expected][] = [
  [
    'आज डेढ़ घंटे का सेशन हुआ, मेहनत सात, रवि और आशा नहीं आए',
    { minutes: 90, rpe: 7, marks: { ravi: 'absent', asha: 'absent' } },
  ],
  ['aaj 90 minute practice, rpe 6, sab aaye', { minutes: 90, rpe: 6, allPresent: true }],
  [
    'One hour speed training, effort 8. Mohit was sick and Sunil on leave.',
    { minutes: 60, rpe: 8, typeTags: ['speed'], marks: { mohit: 'sick', sunil: 'leave' } },
  ],
  ['दो घंटे अभ्यास, बहुत कठिन था। मोहित बीमार है', { minutes: 120, rpe: 8, marks: { mohit: 'sick' } }],
  [
    'ek ghanta technical, mehnat 5, 25 bachche aaye, 3 nahi aaye',
    { minutes: 60, rpe: 5, typeTags: ['technical'], presentCount: 25, absentCount: 3 },
  ],
  [
    'Ravi ko ghutne mein chot lagi, aaj 75 minute, effort 6',
    { minutes: 75, rpe: 6, marks: { ravi: 'injured' }, injuries: { ravi: 'knee' } },
  ],
  ['45 minutes recovery session, intensity 3', { minutes: 45, rpe: 3, typeTags: ['recovery'] }],
  [
    'ढाई घंटे, आरआरपीई नहीं बताया, पूजा यादव प्रतियोगिता में है',
    { minutes: 150, marks: { 'pooja-y': 'competition' } },
  ],
  [
    'Asha absent aur Kavya bimar, session 80 minute ka tha',
    { minutes: 80, marks: { asha: 'absent', kavya: 'sick' } },
  ],
  ['half an hour warm up only, easy session', { minutes: 30, rpe: 2 }],
  ['an hour and a half of strength work, RPE 7', { minutes: 90, rpe: 7, typeTags: ['strength'] }],
  [
    'Ravi, Asha aur Mohit nahi aaye. 60 minute, mehnat 6',
    { minutes: 60, rpe: 6, marks: { ravi: 'absent', asha: 'absent', mohit: 'absent' } },
  ],
  [
    '3 nahi aaye: Sunil, Kavya aur Ravi',
    { absentCount: 3, marks: { sunil: 'absent', kavya: 'absent', ravi: 'absent' } },
  ],
  [
    'सुनील के टखने में चोट, आज सवा घंटा',
    { minutes: 75, marks: { sunil: 'injured' }, injuries: { sunil: 'ankle' } },
  ],
  [
    'Pooja Singh chutti par hai, baaki sab aaye, dedh ghanta, 7 out of 10',
    { minutes: 90, rpe: 7, allPresent: true, marks: { 'pooja-s': 'leave' } },
  ],
  ['2 hours endurance run, very hard', { minutes: 120, rpe: 8, typeTags: ['endurance'] }],
  ['aaj aadha ghanta recovery, halka session', { minutes: 30, typeTags: ['recovery'] }],
  [
    'Mohit hamstring injury, Asha present, 100 minutes total, rpe 9',
    { minutes: 100, rpe: 9, marks: { mohit: 'injured', asha: 'present' }, injuries: { mohit: 'hamstring' } },
  ],
  [
    'सब उपस्थित, एक घंटा तकनीकी अभ्यास, मेहनत चार',
    { minutes: 60, rpe: 4, allPresent: true, typeTags: ['technical'] },
  ],
  ['Kavya exams ki wajah se nahi aayi', { marks: { kavya: 'absent' } }],
  [
    'Sunil and Ravi at competition, session 50 min, effort five',
    { minutes: 50, rpe: 5, marks: { sunil: 'competition', ravi: 'competition' } },
  ],
  ['das mein se chhah mehnat, sawa ghanta speed', { minutes: 75, rpe: 6, typeTags: ['speed'] }],
  ['आशा को कंधे में चोट लगी, वह छुट्टी पर नहीं है', { marks: { asha: 'injured' }, injuries: { asha: 'shoulder' } }],
  [
    'Today 20 kids came, 2 absent, 70 minutes, rpe 5',
    { minutes: 70, rpe: 5, presentCount: 20, absentCount: 2 },
  ],
];

/**
 * Held out: written after the parser was tuned on FIXTURES and never used to tune it, so its accuracy is
 * the honest estimate for new speech.
 */
const HELD_OUT: [string, Expected][] = [
  ['आज सत्तर मिनट गति अभ्यास हुआ, मेहनत छह', { minutes: 70, rpe: 6, typeTags: ['speed'] }],
  ['Kavya aaj nahi aayi, Sunil ko bukhar hai', { marks: { kavya: 'absent', sunil: 'sick' } }],
  ['session was 95 minutes, moderate effort', { minutes: 95, rpe: 4 }],
  ['तीन घंटे प्रतियोगिता अभ्यास, अधिकतम मेहनत', { minutes: 180, rpe: 10, typeTags: ['competition'] }],
  [
    'Ravi Kumar ki kamar mein dard, chot lagi hai',
    { marks: { ravi: 'injured' }, injuries: { ravi: 'back' } },
  ],
  ['18 bachche aaye aur 4 nahi aaye, ek ghanta', { minutes: 60, presentCount: 18, absentCount: 4 }],
  [
    'Mohit and Asha were absent today, 55 minutes, rpe 4',
    { minutes: 55, rpe: 4, marks: { mohit: 'absent', asha: 'absent' } },
  ],
  ['saadhe teen ghante endurance, bahut kathin', { minutes: 210, rpe: 8, typeTags: ['endurance'] }],
  [
    'पूजा सिंह छुट्टी पर, बाकी सब आए, चालीस मिनट रिकवरी',
    { minutes: 40, allPresent: true, typeTags: ['recovery'], marks: { 'pooja-s': 'leave' } },
  ],
  [
    'Sunil ka wrist injured, Kavya at tournament',
    { marks: { sunil: 'injured', kavya: 'competition' }, injuries: { sunil: 'wrist_hand' } },
  ],
  [
    'tactical session for 85 minutes, effort 7, everyone came',
    { minutes: 85, rpe: 7, typeTags: ['tactical'], allPresent: true },
  ],
  ['do ghante, das mein se aath', { minutes: 120, rpe: 8 }],
];

function score(d: VoiceDraft, e: Expected): { ok: number; total: number; misses: string[] } {
  const got = {
    minutes: d.minutes,
    rpe: d.rpe,
    typeTags: [...d.typeTags].sort().join(','),
    marks: Object.fromEntries(d.marks.map((m) => [m.athleteId, m.status])),
    injuries: Object.fromEntries(d.injuries.map((i) => [i.athleteId, i.bodyArea])),
    presentCount: d.presentCount,
    absentCount: d.absentCount,
    allPresent: d.allPresent,
  };
  const want = {
    minutes: e.minutes ?? null,
    rpe: e.rpe ?? null,
    typeTags: [...(e.typeTags ?? [])].sort().join(','),
    marks: e.marks ?? {},
    injuries: e.injuries ?? {},
    presentCount: e.presentCount ?? null,
    absentCount: e.absentCount ?? null,
    allPresent: e.allPresent ?? false,
  };
  const misses: string[] = [];
  let ok = 0;
  for (const k of Object.keys(want) as (keyof typeof want)[]) {
    if (JSON.stringify(got[k]) === JSON.stringify(want[k])) ok++;
    else misses.push(`${k}: got ${JSON.stringify(got[k])}, want ${JSON.stringify(want[k])}`);
  }
  return { ok, total: Object.keys(want).length, misses };
}

function measure(set: [string, Expected][]): { ok: number; total: number; report: string } {
  let ok = 0;
  let total = 0;
  const report: string[] = [];
  for (const [text, expected] of set) {
    const r = score(parseVoiceLog(text, ROSTER, VOCAB), expected);
    ok += r.ok;
    total += r.total;
    if (r.misses.length) report.push(`${text}\n    ${r.misses.join('\n    ')}`);
  }
  return { ok, total, report: report.join('\n') };
}

describe('voice entry parser (FR-TRN-08)', () => {
  it('reaches at least 85% field accuracy on Hindi, Hinglish and English utterances', () => {
    const r = measure(FIXTURES);
    console.info(`voice parser, tuning set: ${r.ok}/${r.total}\n${r.report}`);
    expect(r.ok / r.total).toBeGreaterThanOrEqual(0.85);
  });

  it('reaches at least 85% field accuracy on held-out utterances it was not tuned on', () => {
    const r = measure(HELD_OUT);
    console.info(`voice parser, held out: ${r.ok}/${r.total}\n${r.report}`);
    expect(r.ok / r.total).toBeGreaterThanOrEqual(0.85);
  });

  it.each([
    'Aaj 90 minute technical, sab present the, Ravi absent tha.',
    'aaj 90 minute technical sab present the Ravi absent tha',
    'आज ९० मिनट तकनीकी सब प्रेज़ेंट थे रवि एब्सेंट था',
    'आज नब्बे मिनट टेक्निकल सब प्रेज़ेंट थे रवि एब्सेंट था',
    'ninety minutes technical everyone was present except Ravi who was absent',
  ])('extracts the session and named attendance exception from %s', (text) => {
    expect(parseVoiceLog(text, ROSTER, VOCAB)).toMatchObject({
      minutes: 90,
      typeTags: ['technical'],
      allPresent: true,
      marks: [{ athleteId: 'ravi', status: 'absent' }],
    });
  });

  it('does not mark an athlete present when the coach explicitly says not present', () => {
    expect(parseVoiceLog('Ravi was not present', ROSTER, VOCAB).marks).toMatchObject([
      { athleteId: 'ravi', status: 'absent' },
    ]);
  });

  it('asks the coach when a first name fits two athletes, and uses the surname when given', () => {
    const d = parseVoiceLog('Pooja nahi aayi', ROSTER, VOCAB);
    expect(d.marks).toEqual([]);
    expect(d.ambiguous).toEqual([
      { heard: 'Pooja nahi aayi', athleteIds: ['pooja-y', 'pooja-s'], status: 'absent', reason: null },
    ]);
    expect(parseVoiceLog('Pooja Singh nahi aayi', ROSTER, VOCAB).marks).toMatchObject([
      { athleteId: 'pooja-s', status: 'absent' },
    ]);
  });

  it('does not read everyday words as names or effort', () => {
    const d = parseVoiceLog('the rest were present as usual', ROSTER, VOCAB);
    expect(d).toMatchObject({ marks: [], rpe: null, minutes: null, ambiguous: [] });
  });

  it('records a reason that is not a status (exams) as leave with that reason', () => {
    const d = parseVoiceLog('Kavya exams', ROSTER, VOCAB);
    expect(d.marks).toEqual([{ athleteId: 'kavya', status: 'leave', reason: 'exams', heard: 'Kavya exams' }]);
  });
});
