import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Sex } from '../codes';
import { dobBand, prepareSubject, scorePair, type DuplicateConfig, type DuplicateSubject } from './duplicates';

/** The shipped default (reference seed), so the test proves the configuration we deploy. */
const config = (
  JSON.parse(readFileSync(new URL('../../../db/seeds/reference/config.json', import.meta.url), 'utf8')) as {
    settings: { key: string; value: unknown }[];
  }
).settings.find((x) => x.key === 'registry.duplicate')!.value as DuplicateConfig;

/** Deterministic PRNG (mulberry32) so the synthetic set is the same on every run. */
function rng(seed: number) {
  let a = seed;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)]!,
    chance: (p: number) => next() < p,
  };
}

// [English, Hindi, other spellings people write]
const MALE: [string, string, string[]][] = [
  ['Rahul', 'राहुल', ['Rahool']],
  ['Rohit', 'रोहित', ['Rohitt']],
  ['Amit', 'अमित', ['Ameet']],
  ['Sumit', 'सुमित', ['Sumeet']],
  ['Ankit', 'अंकित', ['Ankeet']],
  ['Vikas', 'विकास', ['Vikash']],
  ['Akash', 'आकाश', ['Aakash']],
  ['Deepak', 'दीपक', ['Dipak']],
  ['Mohammad Arif', 'मोहम्मद आरिफ', ['Mohd Arif', 'Mohammed Arif']],
  ['Shivam', 'शिवम', ['Sivam']],
  ['Saurabh', 'सौरभ', ['Sourabh']],
  ['Gaurav', 'गौरव', ['Gourav']],
  ['Ravi', 'रवि', ['Ravee']],
  ['Sachin', 'सचिन', ['Sachinn']],
  ['Pankaj', 'पंकज', ['Pankaaj']],
  ['Ajay', 'अजय', ['Ajai']],
  ['Vijay', 'विजय', ['Vijai']],
  ['Sanjay', 'संजय', ['Sanjai']],
  ['Manish', 'मनीष', ['Maneesh']],
  ['Nitin', 'नितिन', ['Niteen']],
  ['Arjun', 'अर्जुन', ['Arjoon']],
  ['Harsh', 'हर्ष', ['Harsha']],
  ['Kunal', 'कुणाल', ['Kunaal']],
  ['Yash', 'यश', ['Yashh']],
];
const FEMALE: [string, string, string[]][] = [
  ['Pooja', 'पूजा', ['Puja']],
  ['Priya', 'प्रिया', ['Priyaa']],
  ['Neha', 'नेहा', ['Nehaa']],
  ['Anjali', 'अंजलि', ['Anjalee']],
  ['Lakshmi', 'लक्ष्मी', ['Laxmi']],
  ['Kavya', 'काव्या', ['Kavyaa']],
  ['Asha', 'आशा', ['Aasha']],
  ['Sunita', 'सुनीता', ['Suneeta']],
  ['Komal', 'कोमल', ['Komall']],
  ['Shalini', 'शालिनी', ['Salini']],
  ['Ritu', 'रितु', ['Reetu']],
  ['Nisha', 'निशा', ['Neesha']],
  ['Kajal', 'काजल', ['Kaajal']],
  ['Muskan', 'मुस्कान', ['Muskaan']],
  ['Shivani', 'शिवानी', ['Sivani']],
  ['Aarti', 'आरती', ['Arti']],
  ['Jyoti', 'ज्योति', ['Jyothi']],
  ['Khushi', 'खुशी', ['Kushi']],
  ['Sapna', 'सपना', ['Sapana']],
  ['Divya', 'दिव्या', ['Dibya']],
];
const SURNAMES: [string, string, string[]][] = [
  ['Yadav', 'यादव', ['Yadaw']],
  ['Kumar', 'कुमार', ['Kumaar']],
  ['Singh', 'सिंह', ['Sinha']],
  ['Verma', 'वर्मा', ['Varma']],
  ['Chaudhary', 'चौधरी', ['Choudhary', 'Chaudhari']],
  ['Srivastava', 'श्रीवास्तव', ['Shrivastav']],
  ['Mishra', 'मिश्रा', ['Misra']],
  ['Gupta', 'गुप्ता', ['Guptaa']],
  ['Khan', 'खान', ['Khaan']],
  ['Pal', 'पाल', ['Paal']],
  ['Saroj', 'सरोज', ['Saroz']],
  ['Maurya', 'मौर्य', ['Mourya']],
  ['Tiwari', 'तिवारी', ['Tiwary']],
  ['Pandey', 'पांडेय', ['Pandey']],
  ['Nishad', 'निषाद', ['Nisad']],
  ['Rajbhar', 'राजभर', ['Rajbhaar']],
];
const DISTRICTS = ['d-lko', 'd-bbk', 'd-vns', 'd-gkp', 'd-agr', 'd-mrt'];

interface Person extends DuplicateSubject {
  key: number;
  duplicateOf?: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const phone = (r: ReturnType<typeof rng>) => `9${r.int(100000000, 999999999)}`;

function typo(r: ReturnType<typeof rng>, word: string): string {
  const i = r.int(1, Math.max(1, word.length - 2));
  return r.chance(0.5) ? word.slice(0, i) + word.slice(i + 1) : word.slice(0, i) + word[i] + word.slice(i);
}

/** 950 originals in families (siblings share a guardian phone, surname and district), 2 twin pairs. */
function population(seed: number): Person[] {
  const r = rng(seed);
  const people: Person[] = [];
  while (people.length < 950) {
    const [surEn, surHi] = r.pick(SURNAMES);
    const district = r.pick(DISTRICTS);
    const guardian = phone(r);
    const kids = r.int(1, 3);
    const usedFirst = new Set<string>();
    for (let k = 0; k < kids && people.length < 950; k++) {
      const sex: Sex = r.chance(0.5) ? 'M' : 'F';
      let first = r.pick(sex === 'M' ? MALE : FEMALE);
      while (usedFirst.has(first[0])) first = r.pick(sex === 'M' ? MALE : FEMALE);
      usedFirst.add(first[0]);
      const twin = people.length < 4 && k === 1; // the first two families have twins
      const dob = twin
        ? people[people.length - 1]!.dateOfBirth
        : `${r.int(2006, 2016)}-${pad(r.int(1, 12))}-${pad(r.int(1, 28))}`;
      people.push({
        key: people.length,
        nameEn: `${first[0]} ${surEn}`,
        nameHi: r.chance(0.8) ? `${first[1]} ${surHi}` : null,
        dateOfBirth: dob,
        sex,
        districtId: district,
        phones: r.chance(0.9) ? [guardian] : [],
      });
    }
  }
  return people;
}

/** A second registration of the same child, with the slips that happen in real registers. */
function duplicate(r: ReturnType<typeof rng>, o: Person, key: number): Person {
  const firstList = o.sex === 'M' ? MALE : FEMALE;
  const first = firstList.find(([en]) => o.nameEn.startsWith(`${en} `))!;
  const sur = SURNAMES.find(([en]) => o.nameEn.endsWith(` ${en}`))!;
  let firstEn = first[0];
  let surEn = sur[0];
  const nameStyle = r.int(0, 5);
  if (nameStyle === 1) firstEn = r.pick(first[2]);
  if (nameStyle === 2) surEn = r.pick(sur[2]);
  if (nameStyle === 3) firstEn = typo(r, firstEn);
  let nameEn = `${firstEn} ${surEn}`;
  if (nameStyle === 4) nameEn = `${surEn} ${firstEn}`; // surname first, as on some forms
  if (nameStyle === 5) nameEn = `${first[1]} ${sur[1]}`; // typed in Devanagari
  if (r.chance(0.1) && firstEn.includes(' ')) nameEn = `${firstEn.split(' ').pop()} ${surEn}`; // dropped name

  let dob = o.dateOfBirth;
  const dobSlip = r.int(0, 9);
  const [y, m, d] = dob.split('-').map(Number) as [number, number, number];
  if (dobSlip === 1 && d <= 12 && d !== m) dob = `${y}-${pad(d)}-${pad(m)}`;
  if (dobSlip === 2) dob = `${y}-${pad(m)}-${pad(Math.min(28, d + 1))}`;
  if (dobSlip === 3) dob = `${y + (r.chance(0.5) ? 1 : -1)}-${pad(m)}-${pad(d)}`;

  const phoneRoll = r.next();
  const phones = phoneRoll < 0.6 ? o.phones : phoneRoll < 0.8 ? [] : [phone(r)];
  return {
    key,
    duplicateOf: o.key,
    nameEn,
    nameHi: nameStyle === 5 ? null : r.chance(0.5) ? o.nameHi : null,
    dateOfBirth: dob,
    sex: o.sex,
    districtId: r.chance(0.85) ? o.districtId : r.pick(DISTRICTS),
    phones,
  };
}

describe('duplicate detection (FR-REG-03)', () => {
  // Pairwise scoring of 1,000 seeded records: deterministic, but CPU-heavy when the whole suite runs in parallel.
  it('meets recall ≥ 95% and precision ≥ 90% on 1,000 records with 5% seeded duplicates', () => {
    const originals = population(20261206);
    const r = rng(7);
    const chosen = new Set<number>();
    while (chosen.size < 50) chosen.add(r.int(0, originals.length - 1));
    const dups = [...chosen].map((k, i) => duplicate(r, originals[k]!, 950 + i));
    const all = [...originals, ...dups];
    expect(all).toHaveLength(1000);

    const prepared = all.map(prepareSubject);
    const flagged: [number, number][] = [];
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) {
        const m = scorePair(prepared[i]!, prepared[j]!, config);
        if (m && m.score >= config.threshold) flagged.push([i, j]);
      }
    const isTrue = ([i, j]: [number, number]) =>
      all[j]!.duplicateOf === all[i]!.key || all[i]!.duplicateOf === all[j]!.key;
    const truePositives = flagged.filter(isTrue).length;
    const recall = truePositives / dups.length;
    const precision = truePositives / flagged.length;
    expect(recall, `recall ${recall}`).toBeGreaterThanOrEqual(0.95);
    expect(precision, `precision ${precision} (${flagged.length} flagged)`).toBeGreaterThanOrEqual(0.9);
  }, 30_000);

  it('finds a Devanagari re-registration and leaves a sibling alone', () => {
    const child: DuplicateSubject = {
      nameEn: 'Pooja Yadav',
      nameHi: 'पूजा यादव',
      dateOfBirth: '2012-04-09',
      sex: 'F',
      districtId: 'd-lko',
      phones: ['+91 98390 12345'],
    };
    const again = prepareSubject({ ...child, nameEn: 'पूजा यादव', nameHi: null, phones: ['9839012345'] });
    const sibling = prepareSubject({ ...child, nameEn: 'Priya Yadav', nameHi: null, dateOfBirth: '2010-01-20' });
    expect(scorePair(prepareSubject(child), again, config)!.score).toBeGreaterThanOrEqual(config.threshold);
    const s = scorePair(prepareSubject(child), sibling, config);
    expect(s === null || s.score < config.threshold).toBe(true);
  });

  it('bands dates of birth by the usual typing slips', () => {
    expect(dobBand('2012-04-09', '2012-04-09')).toBe('exact');
    expect(dobBand('2012-04-09', '2012-09-04')).toBe('near'); // day and month swapped
    expect(dobBand('2012-04-09', '2012-04-10')).toBe('near');
    expect(dobBand('2012-04-09', '2013-04-09')).toBe('near');
    expect(dobBand('2012-04-09', '2012-07-30')).toBe('sameYear');
    expect(dobBand('2012-04-09', '2009-11-30')).toBe('else');
  });
});
