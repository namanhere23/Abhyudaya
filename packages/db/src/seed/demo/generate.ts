/**
 * Synthetic demo dataset (PRD §13.8, Appendix C). Everything created here is flagged is_demo and can be
 * removed with resetDemo(). Raw records only — analytics (norms, scores, alerts) are computed by the
 * analytics engine from this data, never planted.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import {
  addDays,
  consentStatusOf,
  decimalAge,
  formatHumanId,
  isMinor,
  isoDate,
  phoneticKey,
  searchText,
  uuidv7,
  type AttendanceStatus,
  type ConsentPurpose,
  type FacilityCondition,
  type Sex,
} from '@khel/core';
import type { Db, Tx } from '../../client';
import { hashPassword } from '../../crypto';
import { ADVISORY_LOCKS } from '../../locks';
import * as s from '../../schema';
import { REFERENCE_DIR } from '../reference';
import { hasDemoData } from '../reset';
import { Rng } from './rng';
import { seedTrackerProfiles } from './tracker';
import { seedRoadmapProgram } from './roadmap';
import handoverExample from '../../../seeds/demo/handover.json';

const DEMO_DIR = join(REFERENCE_DIR, '..', 'demo');
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const loadDemo = (f: string): any => JSON.parse(readFileSync(join(DEMO_DIR, f), 'utf8'));

export const DEMO_PASSWORD = 'Khel@2026';

export interface DemoOptions {
  seed?: number;
  /** 1 = PRD demo size (~1,200 athletes); tests use small scales. */
  scale?: number;
  /** Anchor date (YYYY-MM-DD); defaults to today so the demo always looks current. */
  today?: string;
  /** Weeks of training history (attendance is the bulk of the rows). Default 78 ≈ 18 months (PRD App. C). */
  attendanceWeeks?: number;
}

export type DemoStats = Record<string, number>;

type Quality = 'speed' | 'power' | 'agility' | 'endurance' | 'upper' | 'flexibility' | 'growth';

interface SimAthlete {
  id: string;
  sex: Sex;
  dob: string;
  sportCode: string;
  institutionId: string;
  squadId: string;
  start: string;
  z: Record<Quality, number>;
  rate: number;
  attendP: number;
  plan?: 'asha' | 'kavya' | 'rohit' | 'vikas';
}

async function insertBatched(tx: Tx, table: PgTable, rows: Record<string, unknown>[], size = 400) {
  for (let i = 0; i < rows.length; i += size) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await tx.insert(table).values(rows.slice(i, i + size) as any);
  }
}

async function nextSeqValues(tx: Tx, seq: string, n: number): Promise<number[]> {
  if (n === 0) return [];
  const res = await tx.execute(sql.raw(`select nextval('${seq}')::int as v from generate_series(1, ${n})`));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((res as any).rows as { v: number }[]).map((r) => Number(r.v));
}

export async function seedDemo(db: Db, opts: DemoOptions = {}): Promise<DemoStats> {
  const stats = await ensureDemo(db, opts);
  if (stats === null) throw new Error('Demo data is already loaded; run resetDemo() (pnpm db:reset-demo) instead');
  return stats;
}

/** Populate an empty demo environment, preserving existing data on deploy retries. */
export async function ensureDemo(db: Db, opts: DemoOptions = {}): Promise<DemoStats | null> {
  const rng = new Rng(opts.seed ?? 20261206);
  const scale = opts.scale ?? 1;
  const today = opts.today ?? isoDate(new Date());
  const year = Number(today.slice(0, 4));
  const pop = loadDemo('population.json');
  const names = loadDemo('names.json');
  const stats: DemoStats = {};
  const add = (k: string, n: number) => (stats[k] = (stats[k] ?? 0) + n);
  const passwordHash = hashPassword(DEMO_PASSWORD, 'khel-demo-salt');

  const seeded = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${ADVISORY_LOCKS.demoSeed}::bigint)`);
    if (await hasDemoData(tx)) return false;

    /* ------------------------------ lookups ------------------------------ */
    const districts = await tx.select().from(s.districts);
    const divisions = await tx.select().from(s.divisions);
    const sports = await tx.select().from(s.sports);
    const versions = await tx.select().from(s.testVersions);
    const batteries = await tx.select().from(s.batteries);
    const batteryTests = await tx.select().from(s.batteryTests);
    const reqs = await tx.select().from(s.facilityRequirements);
    const templates = await tx.select().from(s.sessionTemplates);
    const events = await tx.select().from(s.sportEvents);
    if (!sports.length || !versions.length) throw new Error('Load the reference seed before the demo seed');

    const sportBy = new Map(sports.map((x) => [x.code, x]));
    const sportCodeById = new Map(sports.map((x) => [x.id, x.code]));
    const testBy = new Map(versions.filter((v) => v.version === 1).map((v) => [v.testCode, v]));
    const demoDistricts = (pop.districts as string[]).map((c) => districts.find((d) => d.code === c)!);

    /* ------------------------------- users ------------------------------- */
    const users: (typeof s.users.$inferInsert)[] = [];
    const positions: (typeof s.positions.$inferInsert)[] = [];
    // Planted characters (App. C.3) keep unique names so walkthroughs and tests can find them.
    const reserved = new Set([
      'Asha Verma',
      'Kavya Singh',
      'Rohit Kumar',
      'Vikas Nishad',
      'Sunita Yadav',
      'Ramesh Pal',
      'Ramesh Verma',
    ]);
    const person = (sex: Sex): { en: string; hi: string } => {
      const [fn, fnHi] = rng.pick(sex === 'F' ? names.female : names.male) as [string, string];
      const [ln, lnHi] = rng.pick(names.surnames) as [string, string];
      return reserved.has(`${fn} ${ln}`) ? person(sex) : { en: `${fn} ${ln}`, hi: `${fnHi} ${lnHi}` };
    };
    const official = (
      phone: string,
      name: { en: string; hi: string },
      role: s.PositionRow['role'],
      scopeLevel: s.PositionRow['scopeLevel'],
      scopeId: string | null,
      title: string,
      titleHi: string,
      email?: string,
    ) => {
      const id = uuidv7();
      users.push({
        id,
        phone,
        email,
        displayName: name.en,
        displayNameHi: name.hi,
        passwordHash,
        isDemo: true,
        requiresOtp: false,
      });
      positions.push({ title, titleHi, role, scopeLevel, scopeId, holderUserId: id, isDemo: true });
      return id;
    };

    official(
      '9000000005',
      { en: 'Anil Kumar Srivastava', hi: 'अनिल कुमार श्रीवास्तव' },
      'directorate',
      'state',
      null,
      'Joint Director, Sports Directorate',
      'संयुक्त निदेशक, खेल निदेशालय',
      'directorate@demo.abhyudaya.in',
    );
    official(
      '9000000006',
      { en: 'Megha Tripathi', hi: 'मेघा त्रिपाठी' },
      'mis_admin',
      'state',
      null,
      'MIS Cell Administrator',
      'एमआईएस प्रकोष्ठ प्रशासक',
      'mis@demo.abhyudaya.in',
    );
    official(
      '9000000007',
      { en: 'Satish Agarwal', hi: 'सतीश अग्रवाल' },
      'auditor',
      'state',
      null,
      'Internal Auditor',
      'आंतरिक लेखा परीक्षक',
    );
    official(
      '9000000008',
      { en: 'Dr. Farah Naqvi', hi: 'डॉ. फ़राह नक़वी' },
      'sports_scientist',
      'state',
      null,
      'Sports Scientist, Directorate',
      'खेल वैज्ञानिक, निदेशालय',
    );
    // A selection-panel member (a retired coach): added to a selection's panel for a limited time (P14).
    official(
      '9000000009',
      { en: 'Rajendra Prasad Dubey', hi: 'राजेन्द्र प्रसाद दुबे' },
      'panel_member',
      'state',
      null,
      'Selection Panel Member',
      'चयन पैनल सदस्य',
    );

    const demoDivisionIds = [...new Set(demoDistricts.map((d) => d.divisionId))];
    demoDivisionIds.forEach((divId, i) => {
      const div = divisions.find((d) => d.id === divId)!;
      official(
        `90000001${String(i + 1).padStart(2, '0')}`,
        person(rng.chance(0.3) ? 'F' : 'M'),
        'division_officer',
        'division',
        divId,
        `Regional Sports Officer, ${div.name} Division`,
        `क्षेत्रीय क्रीड़ा अधिकारी, ${div.nameHi} मंडल`,
      );
    });
    demoDistricts.forEach((d, i) => {
      official(
        `90000002${String(i + 1).padStart(2, '0')}`,
        person(rng.chance(0.3) ? 'F' : 'M'),
        'district_officer',
        'district',
        d.id,
        `District Sports Officer, ${d.name}`,
        `ज़िला क्रीड़ा अधिकारी, ${d.nameHi}`,
      );
    });

    /* ---------------------------- institutions ---------------------------- */
    const instRows: (typeof s.institutions.$inferInsert)[] = [];
    const instSports: (typeof s.institutionSports.$inferInsert)[] = [];
    const facilityRows: (typeof s.facilities.$inferInsert)[] = [];
    interface SimInst {
      id: string;
      districtCode: string;
      type: string;
      sports: string[];
      name: string;
      residential: boolean;
      video: boolean;
      lowFacility: boolean;
      skipRecentTests: boolean;
    }
    const insts: SimInst[] = [];
    const instSeq = await nextSeqValues(
      tx,
      'institution_human_id_seq',
      demoDistricts.length * pop.institutionTemplates.length,
    );
    let instIdx = 0;
    for (const d of demoDistricts) {
      for (const tpl of pop.institutionTemplates) {
        const id = uuidv7();
        const name = String(tpl.name).replace('{d}', d.name);
        const lowFacility = d.code === 'UP-SNB' && tpl.type === 'stadium';
        const skipRecentTests = d.code === 'UP-BBK' && tpl.type === 'stadium';
        insts.push({
          id,
          districtCode: d.code,
          type: tpl.type,
          sports: tpl.sports,
          name,
          residential: tpl.residential,
          video: ['sports_hostel', 'sports_college'].includes(tpl.type),
          lowFacility,
          skipRecentTests,
        });
        instRows.push({
          id,
          humanId: formatHumanId('institution', instSeq[instIdx++]!),
          name,
          nameHi: String(tpl.nameHi).replace('{dh}', d.nameHi ?? d.name),
          type: tpl.type,
          districtId: d.id,
          address: `${name}, ${d.name}, Uttar Pradesh`,
          latitude: (d.latitude ?? 26.8) + rng.normal(0, 0.03),
          longitude: (d.longitude ?? 80.9) + rng.normal(0, 0.03),
          capacity: rng.int(60, 220),
          isDemo: true,
        });
        for (const sc of tpl.sports as string[]) {
          instSports.push({ institutionId: id, sportId: sportBy.get(sc)!.id });
          for (const r of reqs.filter((x) => x.sportId === sportBy.get(sc)!.id)) {
            if (facilityRows.some((f) => f.institutionId === id && f.facilityTypeCode === r.facilityTypeCode))
              continue;
            const condition: FacilityCondition = lowFacility
              ? rng.weighted([
                  ['poor', 3],
                  ['unavailable', 2],
                  ['fair', 1],
                ])
              : rng.weighted([
                  ['good', 5],
                  ['fair', 3],
                  ['poor', 1],
                  ['unavailable', 0.5],
                ]);
            facilityRows.push({
              institutionId: id,
              facilityTypeCode: r.facilityTypeCode,
              count: condition === 'unavailable' ? 0 : rng.int(1, 3),
              condition,
              lastInspectedOn: isoDate(addDays(today, -rng.int(10, 300))),
            });
          }
        }
        official(
          `9000000${300 + instIdx}`,
          person(rng.chance(0.35) ? 'F' : 'M'),
          'institution_head',
          'institution',
          id,
          `In-charge, ${name}`,
          `प्रभारी, ${String(tpl.nameHi).replace('{dh}', d.nameHi ?? d.name)}`,
        );
      }
    }

    /* ------------------------------ coaches ------------------------------ */
    const coachRows: (typeof s.coaches.$inferInsert)[] = [];
    const coachSportRows: (typeof s.coachSports.$inferInsert)[] = [];
    const qualRows: (typeof s.coachQualifications.$inferInsert)[] = [];
    const squadRows: (typeof s.squads.$inferInsert)[] = [];
    const squadCoachRows: (typeof s.squadCoaches.$inferInsert)[] = [];
    interface SimSquad {
      id: string;
      institution: SimInst;
      sportCode: string;
      coachId: string;
      effect: number;
      weekdays: number[];
    }
    const squadsSim: SimSquad[] = [];
    const coachPairs = insts.flatMap((inst) => inst.sports.map((sc) => ({ inst, sc })));
    const coachSeq = await nextSeqValues(tx, 'coach_human_id_seq', coachPairs.length);
    coachPairs.forEach(({ inst, sc }, i) => {
      const isSunita = inst.districtCode === 'UP-LKO' && inst.type === 'sports_hostel' && sc === 'ATHLETICS';
      const isRamesh = inst.lowFacility && sc === 'ATHLETICS';
      const sex: Sex = isSunita ? 'F' : isRamesh ? 'M' : rng.chance(0.3) ? 'F' : 'M';
      const name = isSunita
        ? { en: 'Sunita Yadav', hi: 'सुनीता यादव' }
        : isRamesh
          ? { en: 'Ramesh Pal', hi: 'रमेश पाल' }
          : person(sex);
      const userId = uuidv7();
      const coachId = uuidv7();
      const phone = isSunita ? '9000000001' : `90000010${String(i + 1).padStart(2, '0')}`;
      users.push({ id: userId, phone, displayName: name.en, displayNameHi: name.hi, isDemo: true });
      positions.push({
        title: `Coach (${sportBy.get(sc)!.name}), ${inst.name}`,
        titleHi: `प्रशिक्षक (${sportBy.get(sc)!.nameHi})`,
        role: 'coach',
        scopeLevel: 'institution',
        scopeId: inst.id,
        holderUserId: userId,
        isDemo: true,
      });
      coachRows.push({
        id: coachId,
        humanId: formatHumanId('coach', coachSeq[i]!, year - rng.int(1, 8)),
        userId,
        nameEn: name.en,
        nameHi: name.hi,
        nameKey: phoneticKey(name.en),
        searchText: `${searchText(name.en)} ${searchText(name.hi)}`,
        phone,
        sex,
        employmentType: rng.weighted([
          ['regular', 4],
          ['contractual', 5],
          ['part_time', 1],
        ]),
        experienceYears: isRamesh ? 6 : rng.int(1, 22),
        primaryInstitutionId: inst.id,
        joinedOn: isoDate(addDays(today, -rng.int(400, 3000))),
        bio: null,
        isDemo: true,
      });
      coachSportRows.push({ coachId, sportId: sportBy.get(sc)!.id });
      qualRows.push({
        coachId,
        name: rng.chance(0.6)
          ? 'NIS Diploma in Sports Coaching'
          : 'Certificate Course in Sports Coaching (NIS)',
        issuer: 'Sports Authority of India',
        year: year - rng.int(2, 20),
        level: rng.chance(0.6) ? 'Diploma' : 'Certificate',
      });
      if (rng.chance(0.4))
        qualRows.push({
          coachId,
          name: 'Fit India Fitness Assessment Training',
          issuer: 'Fit India Mission',
          year: year - rng.int(0, 4),
          level: 'Workshop',
        });
      const squadId = uuidv7();
      const weekdays = rng.chance(0.5) ? [1, 2, 3, 4, 5] : [1, 2, 4, 5, 6];
      squadRows.push({
        id: squadId,
        institutionId: inst.id,
        sportId: sportBy.get(sc)!.id,
        name: `${sportBy.get(sc)!.name} — Squad A`,
        ageBand: 'U18',
        timetable: weekdays.map((weekday) => ({ weekday, start: '06:00', minutes: 120 })),
        isDemo: true,
      });
      squadCoachRows.push({ squadId, coachId, role: 'head', validFrom: isoDate(addDays(today, -600)) });
      squadsSim.push({
        id: squadId,
        institution: inst,
        sportCode: sc,
        coachId,
        effect: isRamesh ? 0.55 : rng.normal(0, 0.12),
        weekdays,
      });
    });

    /* ------------------------------ athletes ------------------------------ */
    const perSquad = Math.max(3, Math.round(18 * scale));
    const sim: SimAthlete[] = [];
    const athleteRows: (typeof s.athletes.$inferInsert)[] = [];
    const guardianRows: (typeof s.guardians.$inferInsert)[] = [];
    const consentRows: (typeof s.consents.$inferInsert)[] = [];
    const enrolRows: (typeof s.enrolments.$inferInsert)[] = [];
    const total = squadsSim.length * perSquad;
    const athSeq = await nextSeqValues(tx, 'athlete_human_id_seq', total);
    let a = 0;
    for (const sq of squadsSim) {
      for (let k = 0; k < perSquad; k++) {
        let plan: SimAthlete['plan'];
        if (
          k === 0 &&
          sq.institution.districtCode === 'UP-LKO' &&
          sq.institution.type === 'sports_hostel' &&
          sq.sportCode === 'ATHLETICS'
        )
          plan = 'asha';
        if (
          k === 0 &&
          sq.institution.districtCode === 'UP-VNS' &&
          sq.institution.type === 'sports_hostel' &&
          sq.sportCode === 'WRESTLING'
        )
          plan = 'kavya';
        if (
          k === 1 &&
          sq.institution.districtCode === 'UP-LKO' &&
          sq.institution.type === 'sports_hostel' &&
          sq.sportCode === 'ATHLETICS'
        )
          plan = 'rohit';
        if (
          k === 0 &&
          sq.institution.districtCode === 'UP-MZP' &&
          sq.institution.type === 'stadium' &&
          sq.sportCode === 'KABADDI'
        )
          plan = 'vikas';
        const sex: Sex =
          plan === 'asha' || plan === 'kavya' ? 'F' : plan ? 'M' : rng.chance(0.47) ? 'F' : 'M';
        const name =
          plan === 'asha'
            ? { en: 'Asha Verma', hi: 'आशा वर्मा' }
            : plan === 'kavya'
              ? { en: 'Kavya Singh', hi: 'काव्या सिंह' }
              : plan === 'rohit'
                ? { en: 'Rohit Kumar', hi: 'रोहित कुमार' }
                : plan === 'vikas'
                  ? { en: 'Vikas Nishad', hi: 'विकास निषाद' }
                  : person(sex);
        const ageNow = plan === 'asha' ? 15.4 : plan === 'kavya' ? 13.6 : rng.next() * 7.5 + 10.5;
        let dob = isoDate(addDays(today, -Math.round(ageNow * 365.2425)));
        if (plan === 'kavya')
          dob = `${Number(today.slice(0, 4)) - 14}-12-${String(rng.int(5, 28)).padStart(2, '0')}`;
        const start = isoDate(addDays(today, -rng.int(plan ? 560 : 90, 600))); // up to ~20 months of history
        const g = rng.normal();
        const zq = (): number => 0.6 * g + 0.8 * rng.normal() + 0.3;
        const z: Record<Quality, number> = {
          speed: zq(),
          power: zq(),
          agility: zq(),
          endurance: zq(),
          upper: zq(),
          flexibility: rng.normal(),
          growth: rng.normal(),
        };
        let rate = rng.normal(0.25, 0.22) + sq.effect;
        if (plan === 'asha') {
          Object.assign(z, { speed: 1.3, power: 1.1, agility: 0.9, endurance: 0.6 });
          rate = 0.45;
        }
        if (plan === 'kavya') {
          // Late-born, late maturer who improves fast: the "late developer" watchlist case.
          Object.assign(z, {
            speed: -0.6,
            power: -0.4,
            agility: -0.5,
            endurance: -0.3,
            upper: -0.4,
            growth: -1.1,
          });
          rate = 1.15;
        }
        const id = uuidv7();
        const athlete: SimAthlete = {
          id,
          sex,
          dob,
          sportCode: sq.sportCode,
          institutionId: sq.institution.id,
          squadId: sq.id,
          start,
          z,
          rate,
          attendP: plan === 'asha' ? 0.92 : Math.min(0.99, Math.max(0.55, rng.normal(0.85, 0.08))),
          plan,
        };
        sim.push(athlete);
        let userId: string | null = null;
        if (plan === 'asha') {
          userId = uuidv7();
          users.push({
            id: userId,
            phone: '9000000010',
            displayName: name.en,
            displayNameHi: name.hi,
            isDemo: true,
          });
          positions.push({
            title: 'Athlete',
            titleHi: 'खिलाड़ी',
            role: 'athlete',
            scopeLevel: 'self',
            scopeId: id,
            holderUserId: userId,
            isDemo: true,
          });
        }
        athleteRows.push({
          id,
          humanId: formatHumanId('athlete', athSeq[a++]!, Number(start.slice(0, 4))),
          nameEn: name.en,
          nameHi: name.hi,
          nameKey: phoneticKey(name.en),
          searchText: `${searchText(name.en)} ${searchText(name.hi)}`,
          dateOfBirth: dob,
          sex,
          homeDistrictId: demoDistricts.find((d) => d.code === sq.institution.districtCode)!.id,
          school: rng.chance(0.7) ? 'Government Inter College' : null,
          schoolClass: String(Math.min(12, Math.max(5, Math.floor(ageNow) - 5))),
          primaryInstitutionId: sq.institution.id,
          primarySportId: sportBy.get(sq.sportCode)!.id,
          trainingStartedOn: isoDate(addDays(start, -rng.int(0, plan === 'kavya' ? 200 : 900))),
          userId,
          isDemo: true,
        });
        const guardianId = uuidv7();
        if (isMinor(dob, today)) {
          const parent = person(rng.chance(0.6) ? 'M' : 'F');
          const surname = name.en.split(' ').at(-1);
          const gPhone = plan === 'asha' ? '9000000011' : `98${String(10000000 + a * 7919).slice(-8)}`;
          let gUser: string | null = null;
          if (plan === 'asha') {
            gUser = uuidv7();
            users.push({
              id: gUser,
              phone: gPhone,
              displayName: 'Ramesh Verma',
              displayNameHi: 'रमेश वर्मा',
              isDemo: true,
            });
            positions.push({
              title: 'Guardian',
              titleHi: 'अभिभावक',
              role: 'guardian',
              scopeLevel: 'self',
              scopeId: null,
              holderUserId: gUser,
              isDemo: true,
            });
          }
          guardianRows.push({
            id: guardianId,
            athleteId: id,
            name: plan === 'asha' ? 'Ramesh Verma' : `${parent.en.split(' ')[0]} ${surname}`,
            nameHi: plan === 'asha' ? 'रमेश वर्मा' : parent.hi,
            relationship: rng.chance(0.7) ? 'father' : 'mother',
            phone: gPhone,
            userId: gUser,
          });
        }
        const purposes: ConsentPurpose[] = rng.chance(0.85)
          ? ['development_monitoring', 'video', 'guardian_messages']
          : ['development_monitoring', 'guardian_messages'];
        const athleteRow = athleteRows.at(-1)!;
        if (athleteRow.id !== id) throw new Error('demo seed: athlete row out of order');
        athleteRow.consentPurposes = purposes;
        athleteRow.consentStatus = consentStatusOf(purposes, true);
        consentRows.push({
          athleteId: id,
          guardianId: isMinor(dob, today) ? guardianId : null,
          noticeVersion: '2026-v1',
          purposes,
          method: 'paper_guardian_otp',
          otpVerifiedAt: new Date(`${start}T05:30:00Z`),
          givenAt: new Date(`${start}T05:30:00Z`),
        });
        enrolRows.push({
          athleteId: id,
          institutionId: sq.institution.id,
          sportId: sportBy.get(sq.sportCode)!.id,
          squadId: sq.id,
          residential: sq.institution.residential,
          status: 'active',
          startOn: start,
        });
      }
    }

    await insertBatched(tx, s.users, users);
    await insertBatched(tx, s.positions, positions);
    await insertBatched(tx, s.institutions, instRows);
    await insertBatched(tx, s.institutionSports, instSports);
    await insertBatched(tx, s.facilities, facilityRows);
    await insertBatched(tx, s.coaches, coachRows);
    await insertBatched(tx, s.coachSports, coachSportRows);
    await insertBatched(tx, s.coachQualifications, qualRows);
    await insertBatched(tx, s.squads, squadRows);
    await insertBatched(tx, s.squadCoaches, squadCoachRows);
    await insertBatched(tx, s.athletes, athleteRows);
    await insertBatched(tx, s.guardians, guardianRows);
    await insertBatched(tx, s.consents, consentRows);
    await insertBatched(tx, s.enrolments, enrolRows);
    const handoverAthlete = sim.find((athlete) => athlete.plan === 'asha');
    const handoverAuthor = handoverAthlete && positions.find(
      (position) => position.role === 'institution_head' && position.scopeId === handoverAthlete.institutionId,
    )?.holderUserId;
    if (handoverAthlete && handoverAuthor) {
      const written = addDays(today, -2);
      await tx.insert(s.athleteHandovers).values({
        athleteId: handoverAthlete.id, authorId: handoverAuthor, ...handoverExample,
        createdAt: written, updatedAt: written, publishedAt: written,
      });
    }
    add('users', users.length);
    add('institutions', instRows.length);
    add('facilities', facilityRows.length);
    add('coaches', coachRows.length);
    add('squads', squadRows.length);
    add('athletes', athleteRows.length);
    add('guardians', guardianRows.length);

    /* ---------------------------- assessments ---------------------------- */
    const popTest = (
      code: string,
      sex: Sex,
      age: number,
    ): { mean: number; sd: number; quality: Quality } | null => {
      const p = pop.tests[code];
      if (!p) return null;
      const [lo, hi] = p[sex === 'F' ? 'F' : 'M'] as [number, number];
      const f = Math.min(1, Math.max(0, (age - p.ageLo) / (p.ageHi - p.ageLo)));
      return { mean: lo + (hi - lo) * f, sd: p.sd, quality: (p.quality ?? 'growth') as Quality };
    };
    const resolveBattery = (sportCode: string, age: number) => {
      const sportId = sportBy.get(sportCode)!.id;
      const candidates = batteries
        .filter((b) => (b.sportId === null || b.sportId === sportId) && age >= b.ageMin && age <= b.ageMax)
        .sort((x, y) => y.priority - x.priority);
      return candidates[0];
    };
    const cycles = 9; // 8 intervals of 70 days ≈ 18 months of assessment history
    const cycleDates = Array.from({ length: cycles }, (_, k) =>
      isoDate(addDays(today, -10 - 70 * (cycles - 1 - k))),
    );
    const eventRows: (typeof s.assessmentEvents.$inferInsert)[] = [];
    const resultRows: (typeof s.results.$inferInsert)[] = [];
    const eventKey = new Map<string, string>();
    for (const inst of insts) {
      cycleDates.forEach((date, k) => {
        if (inst.skipRecentTests && k >= cycles - 2) return;
        const id = uuidv7();
        eventKey.set(`${inst.id}:${k}`, id);
        eventRows.push({
          id,
          institutionId: inst.id,
          name: `Test day ${k + 1}`,
          scheduledOn: date,
          heldOn: date,
          surface: rng.pick(['grass', 'cinder', 'synthetic']),
          indoor: false,
          temperatureC: Math.round(rng.normal(27, 6)),
          timingMethod: 'hand_timed',
          status: 'locked',
          isDemo: true,
        });
      });
    }
    const growthOffset = (ath: SimAthlete, date: string): number =>
      ath.plan === 'asha' && date >= cycleDates[cycles - 2]!
        ? date === cycleDates[cycles - 1]
          ? 4
          : 0.6
        : 0;
    for (const ath of sim) {
      cycleDates.forEach((date, k) => {
        const eventId = eventKey.get(`${ath.institutionId}:${k}`);
        if (!eventId || date < ath.start) return;
        const age = decimalAge(ath.dob, date);
        if (age < 9) return;
        const battery = resolveBattery(ath.sportCode, age);
        if (!battery) return;
        const years = decimalAge(ath.start, date);
        const codes = batteryTests.filter((bt) => bt.batteryId === battery.id).map((bt) => bt.testCode);
        for (const code of codes) {
          const tv = testBy.get(code);
          const p = popTest(code, ath.sex, age);
          if (!tv || !p || age < tv.minAge || age > tv.maxAge) continue;
          if (code === 'CMJ_VIDEO' && !instsById(insts, ath.institutionId).video) continue;
          if (!tv.isGrowth && rng.chance(0.04)) continue; // occasional missing test
          let zNow = p.quality === 'growth' ? ath.z.growth : ath.z[p.quality] + ath.rate * years;
          // Planted stall: Asha's speed and power stop progressing for the last three cycles (App. C.3).
          // Each cycle her z-score lands about 1.45 SD below what her previous one predicts (conditional
          // progress, PRD §15.3, with the reference correlation of 0.7), with less measurement noise than
          // usual, so the composite sits in the Stalled band whatever the demo scale.
          const planted =
            ath.plan === 'asha' && (p.quality === 'speed' || p.quality === 'power') && k >= cycles - 3;
          if (planted) {
            const yearsAtStall = decimalAge(ath.start, cycleDates[cycles - 4]!);
            zNow = ath.z[p.quality] + ath.rate * yearsAtStall;
            for (let j = cycles - 3; j <= k; j++) zNow = 0.7 * zNow - 1.45 * Math.sqrt(1 - 0.7 ** 2);
          }
          const noise = rng.normal(0, tv.typicalError / p.sd) * (planted ? 0.4 : 1);
          const sign = tv.direction === 'lower' ? -1 : 1;
          let value = p.mean + sign * p.sd * (zNow + noise);
          if (code === 'HEIGHT') value += growthOffset(ath, date);
          if (code === 'SITTING_HEIGHT') value += growthOffset(ath, date) * 0.5;
          const [minV, maxV] = plausibleRange(tv.plausibility, age);
          value = Math.min(maxV, Math.max(minV, value));
          const factor = 10 ** tv.decimals;
          const attempts = Array.from(
            { length: tv.attempts },
            (_, i) =>
              Math.round(
                (i === 0 ? value : value - sign * Math.abs(rng.normal(0, tv.typicalError))) * factor,
              ) / factor,
          );
          const counted =
            tv.scoringRule === 'best'
              ? sign > 0
                ? Math.max(...attempts)
                : Math.min(...attempts)
              : attempts.at(-1)!;
          const method =
            code === 'CMJ_VIDEO' ? 'video' : tv.methods.includes('hand_timed') ? 'hand_timed' : 'manual';
          resultRows.push({
            eventId,
            athleteId: ath.id,
            testVersionId: tv.id,
            testCode: code,
            attempts,
            value: counted,
            unit: tv.unit,
            method,
            measuredOn: date,
            verification: 'unverified',
            videoMeta:
              method === 'video'
                ? { frameRate: 240, modelVersion: 'pose-jump-0.1-demo', confidence: 0.9 }
                : null,
          });
        }
      });
    }
    await insertBatched(tx, s.assessmentEvents, eventRows);
    await insertBatched(tx, s.results, resultRows, 600);
    add('assessment_events', eventRows.length);
    add('results', resultRows.length);

    /* ------------------------------ training ------------------------------ */
    const weeks = opts.attendanceWeeks ?? 78;
    const sessionRows: (typeof s.trainingSessions.$inferInsert)[] = [];
    const attendanceRows: (typeof s.attendance.$inferInsert)[] = [];
    const absenceReasons: [AttendanceStatus, number][] = [
      ['absent', 3],
      ['sick', 2],
      ['leave', 2],
      ['competition', 1],
      ['unexplained', 2],
    ];
    const bySquad = new Map<string, SimAthlete[]>();
    for (const ath of sim) bySquad.set(ath.squadId, [...(bySquad.get(ath.squadId) ?? []), ath]);
    for (const sq of squadsSim) {
      const sportTemplates = templates.filter(
        (t) => t.sportId === null || sportCodeById.get(t.sportId) === sq.sportCode,
      );
      const sessionDates: string[] = [];
      for (let d = weeks * 7; d >= 1; d--) {
        const date = isoDate(addDays(today, -d));
        if (sq.weekdays.includes(new Date(`${date}T00:00:00Z`).getUTCDay())) sessionDates.push(date);
      }
      sessionDates.forEach((date, idx) => {
        const tpl = rng.pick(sportTemplates);
        const minutes = rng.int(90, 120);
        const rpe = Math.min(10, Math.max(1, Math.round(rng.normal(tpl.defaultRpe, 1))));
        const sessionId = uuidv7();
        sessionRows.push({
          id: sessionId,
          squadId: sq.id,
          coachId: sq.coachId,
          sessionDate: date,
          startTime: '06:00',
          plannedMinutes: 120,
          actualMinutes: minutes,
          templateId: tpl.id,
          typeTags: tpl.typeTags,
          squadRpe: rpe,
          load: rpe * minutes,
          source: 'manual',
        });
        const remaining = sessionDates.length - idx;
        for (const ath of bySquad.get(sq.id) ?? []) {
          if (date < ath.start) continue;
          let status: AttendanceStatus = rng.chance(ath.attendP) ? 'present' : rng.weighted(absenceReasons);
          if (ath.plan === 'vikas' && remaining <= 4) status = 'unexplained';
          if (ath.plan === 'rohit' && remaining <= 14) status = 'injured';
          attendanceRows.push({
            sessionId,
            athleteId: ath.id,
            status,
            rpe: status === 'present' ? rpe : null,
          });
        }
      });
    }
    await insertBatched(tx, s.trainingSessions, sessionRows);
    await insertBatched(tx, s.attendance, attendanceRows, 800);
    add('training_sessions', sessionRows.length);
    add('attendance', attendanceRows.length);

    /* ------------------------------ injuries ------------------------------ */
    const injuryRows: (typeof s.injuries.$inferInsert)[] = [];
    for (const ath of sim) {
      if (ath.plan === 'rohit') {
        injuryRows.push({
          athleteId: ath.id,
          occurredOn: isoDate(addDays(today, -20)),
          bodyArea: 'hamstring',
          type: 'strain',
          trainingImpact: 'none',
          expectedReturnOn: isoDate(addDays(today, -5)),
          medicalNotes: 'Grade 1 hamstring strain; physiotherapy twice weekly.',
        });
      } else if (rng.chance(0.03)) {
        const occurred = rng.int(5, 300);
        const open = occurred < 30;
        injuryRows.push({
          athleteId: ath.id,
          occurredOn: isoDate(addDays(today, -occurred)),
          bodyArea: rng.pick(['ankle', 'knee', 'shoulder', 'back', 'wrist_hand']),
          type: rng.pick(['sprain', 'strain', 'contusion']),
          trainingImpact: rng.pick(['modified', 'none']),
          expectedReturnOn: isoDate(addDays(today, -occurred + rng.int(10, 40))),
          returnedOn: open ? null : isoDate(addDays(today, -occurred + rng.int(12, 45))),
        });
      }
    }
    await insertBatched(tx, s.injuries, injuryRows);
    add('injuries', injuryRows.length);

    /* ---------------------------- competitions ---------------------------- */
    const compRows: (typeof s.competitions.$inferInsert)[] = [];
    const compResultRows: (typeof s.competitionResults.$inferInsert)[] = [];
    const boutRows: (typeof s.bouts.$inferInsert)[] = [];
    const ev100 = events.find((e) => e.code === 'ATH_100M')!;
    const evWr = events.find((e) => e.code === 'WR_FREESTYLE')!;
    const compDates = [isoDate(addDays(today, -420)), isoDate(addDays(today, -60))];
    for (const d of demoDistricts) {
      for (const [ci, date] of compDates.entries()) {
        for (const sc of ['ATHLETICS', 'WRESTLING']) {
          const compId = uuidv7();
          const sport = sportBy.get(sc)!;
          compRows.push({
            id: compId,
            name: `${d.name} District ${sport.name} Championship ${Number(date.slice(0, 4))}`,
            nameHi: `${d.nameHi} ज़िला ${sport.nameHi} चैंपियनशिप`,
            organiser: `District Sports Office, ${d.name}`,
            level: 'district',
            stream: 'open',
            sportId: sport.id,
            ageCategories: ['U14', 'U16', 'U18'],
            startOn: date,
            endOn: date,
            venue: `${d.name} Regional Sports Stadium`,
            districtId: d.id,
            status: 'approved',
            isDemo: true,
          });
          const entrants = sim.filter(
            (x) =>
              x.sportCode === sc &&
              instsById(insts, x.institutionId).districtCode === d.code &&
              x.start <= date,
          );
          for (const sex of ['F', 'M'] as Sex[]) {
            const field = entrants
              .filter((x) => x.sex === sex)
              .map((x) => {
                const age = decimalAge(x.dob, date);
                const p = popTest('SPRINT_50M', sex, age)!;
                const z = x.z.speed + x.rate * decimalAge(x.start, date) + rng.normal(0, 0.3);
                return {
                  x,
                  z,
                  perf:
                    sc === 'ATHLETICS'
                      ? Math.round(
                          (pop.eventFromTest.ATH_100M.a * (p.mean - p.sd * z) +
                            pop.eventFromTest.ATH_100M.b) *
                            100,
                        ) / 100
                      : null,
                };
              });
            field.sort((p, q) => q.z - p.z);
            field.forEach((f, rank) => {
              compResultRows.push({
                competitionId: compId,
                athleteId: f.x.id,
                eventId: sc === 'ATHLETICS' ? ev100.id : evWr.id,
                ageCategory: 'U18',
                round: 'final',
                performance: f.perf,
                unit: sc === 'ATHLETICS' ? 's' : 'rank',
                rank: rank + 1,
                medal: rank === 0 ? 'gold' : rank === 1 ? 'silver' : rank === 2 ? 'bronze' : null,
                fieldSize: field.length,
                verification: ci === 0 || rng.chance(0.7) ? 'verified' : 'unverified',
                source: 'manual',
              });
            });
            if (sc === 'WRESTLING') {
              for (let i = 0; i + 1 < field.length; i += 2) {
                const [w, l] = [field[i]!, field[i + 1]!];
                boutRows.push({
                  competitionId: compId,
                  sportId: sport.id,
                  athleteId: w.x.id,
                  opponentAthleteId: l.x.id,
                  round: 'pool',
                  score: `${rng.int(5, 10)}-${rng.int(0, 4)}`,
                  outcome: 'win',
                  boutDate: date,
                  verification: 'verified',
                });
                boutRows.push({
                  competitionId: compId,
                  sportId: sport.id,
                  athleteId: l.x.id,
                  opponentAthleteId: w.x.id,
                  round: 'pool',
                  score: `${rng.int(0, 4)}-${rng.int(5, 10)}`,
                  outcome: 'loss',
                  boutDate: date,
                  verification: 'verified',
                });
              }
            }
          }
        }
      }
    }
    await insertBatched(tx, s.competitions, compRows);
    await insertBatched(tx, s.competitionResults, compResultRows);
    await insertBatched(tx, s.bouts, boutRows);
    add('competitions', compRows.length);
    add('competition_results', compResultRows.length);
    add('bouts', boutRows.length);
    // A future program and starting assumptions only. All report rows come from the planner.
    const scenario = loadDemo('strategy.json');
    const startOn = isoDate(addDays(today, scenario.daysAhead));
    const [meet] = await tx.insert(s.competitions).values({
      name:scenario.name, nameHi:scenario.nameHi, sportId:ev100.sportId,level:'district',
      districtId:demoDistricts[0]!.id,ageCategories:[scenario.ageCategory],startOn,endOn:startOn,isDemo:true
    }).returning({id:s.competitions.id});
    for(const pos of await tx.select().from(s.positions)){
      if(!pos.holderUserId || !pos.isDemo || !['division_officer','district_officer','directorate','coach'].includes(pos.role))continue;
      const objective = {competitionId:meet!.id,target:scenario.target,preparationSlots:scenario.preparationSlots,
        programComplete:true,categories:(['F','M'] as const).map(sex=>({eventId:ev100.id,sex,ageCategory:scenario.ageCategory,
        entryLimit:scenario.entryLimit,awards:scenario.awards,source:scenario.source,reference:scenario.reference,
        bornFrom:String(Number(startOn.slice(0,4))-17)+'-01-01',bornThrough:startOn}))};
      await tx.insert(s.strategyRevisions).values({planId:uuidv7(),revision:1,ownerId:pos.holderUserId,
        positionId:pos.id,competitionId:meet!.id,label:scenario.label,objective});
    }
    await seedRoadmapProgram(tx);
    stats.wearableReadings = (await seedTrackerProfiles(tx, today)).readings;
    return true;
  });
  if (!seeded) return null;
  // Give PostgreSQL and PGlite accurate row counts immediately after the bulk demo load.
  // The dashboard's live district aggregates otherwise start with empty-table estimates.
  await db.execute(sql`analyze`);
  return stats;
}

const instCache = new WeakMap<object, Map<string, { districtCode: string; video: boolean }>>();
function instsById<T extends { id: string; districtCode: string; video: boolean }>(list: T[], id: string): T {
  let map = instCache.get(list);
  if (!map) {
    map = new Map(list.map((i) => [i.id, i]));
    instCache.set(list, map);
  }
  return map.get(id) as T;
}

function plausibleRange(bands: s.PlausibilityBand[], age: number): [number, number] {
  const band = bands.find((b) => age >= b.ageMin && age <= b.ageMax) ?? bands[0];
  return band ? [band.min, band.max] : [-Infinity, Infinity];
}
