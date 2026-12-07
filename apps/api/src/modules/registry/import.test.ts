import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { count, eq } from 'drizzle-orm';
import { parseCsv, toCsv } from '@khel/core';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';
import { institutionHead } from './fixtures.test-util';

let h: Harness;
let head: Awaited<ReturnType<typeof institutionHead>>;
beforeAll(async () => {
  h = await createHarness();
  head = await institutionHead(h);
});
afterAll(async () => h?.close());

const ATHLETE_HEADER = ['name_en', 'name_hi', 'date_of_birth', 'sex', 'institution_id', 'sport_code', 'squad', 'guardian_name', 'guardian_relationship', 'guardian_phone'];
const csvFile = (rows: string[][], header = ATHLETE_HEADER) => ({
  filename: 'athletes.csv',
  contentBase64: Buffer.from(toCsv([header, ...rows]), 'utf8').toString('base64'),
});
const athleteRow = (name: string, dob: string, phone: string, over: Partial<Record<string, string>> = {}) => {
  const v: Record<string, string> = {
    name_en: name,
    name_hi: '',
    date_of_birth: dob,
    sex: 'F',
    institution_id: head.institutionHumanId,
    sport_code: head.sportCode,
    squad: head.squadName,
    guardian_name: `Guardian of ${name}`,
    guardian_relationship: 'father',
    guardian_phone: phone,
    ...over,
  };
  return ATHLETE_HEADER.map((k) => v[k]!);
};
const athleteCount = async () => (await h.handle.db.select({ n: count() }).from(s.athletes))[0]!.n;
const post = (url: string, body: unknown) => h.inject('POST', url, { token: head.token, body });

/** Deterministic, mutually dissimilar names so the 2,000-row file has no accidental duplicates. */
function* names(seed = 7) {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648), x / 2147483648);
  const word = () => {
    const c = 'bcdfghjklmnprstvwyz';
    const v = 'aeiou';
    let w = '';
    for (let i = 0; i < 4; i++) w += c[Math.floor(rnd() * c.length)]! + v[Math.floor(rnd() * v.length)]!;
    return w[0]!.toUpperCase() + w.slice(1);
  };
  for (;;) yield { name: `${word()} ${word()}`, day: 1 + Math.floor(rnd() * 28), month: 1 + Math.floor(rnd() * 12), year: 2008 + Math.floor(rnd() * 6) };
}

describe('templates', () => {
  it('serves a CSV template with required columns marked', async () => {
    const res = await h.inject('GET', '/api/v1/registry/import/athletes/template?format=csv', { token: head.token });
    expect(res.statusCode).toBe(200);
    const [header] = parseCsv(res.body);
    expect(header).toContain('name_en*');
    expect(header).toContain('guardian_phone');
  });

  it('serves an XLSX template with bilingual instructions and sport codes', async () => {
    const res = await h.inject('GET', '/api/v1/registry/import/coaches/template?format=xlsx', { token: head.token });
    expect(res.statusCode).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Data', 'Instructions', 'Sport codes']);
    expect(JSON.stringify(wb.getWorksheet('Instructions')!.getRow(2).values)).toContain('नाम');
  });

  it('is limited to roles that may register', async () => {
    const auditor = await h.tokenFor('auditor');
    expect((await h.inject('GET', '/api/v1/registry/import/athletes/template', { token: auditor.token })).statusCode).toBe(403);
  });
});

describe('athlete import (FR-REG-09)', () => {
  it('dry-runs with row and column errors in English and Hindi, writing nothing', async () => {
    const before = await athleteCount();
    const file = csvFile([
      athleteRow('Pavitra Shrivastav', '12-05-2012', '9811100001'),
      athleteRow('Bad Date', '31-02-2012', '9811100002'),
      athleteRow('No Squad', '01-01-2011', '9811100003', { squad: 'Imaginary Squad' }),
      athleteRow('Pavitra Shrivastava', '12-05-2012', '9811100001'),
      athleteRow('Unknown Place', '01-01-2011', '9811100004', { institution_id: 'UPI-9999-9', guardian_phone: '12345' }),
    ]);
    const res = await post('/api/v1/registry/import/athletes/dry-run', file);
    expect(res.statusCode).toBe(200);
    const r = res.json();
    expect(r).toMatchObject({ total: 5, valid: 1, invalidRows: 4, missingColumns: [] });
    const at = (row: number) => r.errors.filter((e: { row: number }) => e.row === row);
    expect(at(3)).toMatchObject([{ column: 'date_of_birth', code: 'invalid_date' }]);
    expect(at(4)).toMatchObject([{ column: 'squad', code: 'unknown_squad' }]);
    expect(at(5)).toMatchObject([{ column: 'name_en', code: 'duplicate_in_file', params: { rows: '2' } }]);
    expect(at(6).map((e: { code: string }) => e.code).sort()).toEqual(['invalid_phone', 'unknown_institution']);
    expect(at(3)[0].message).toBe('Date of birth: not a valid date (use 14-03-2011)');
    expect(at(3)[0].messageHi).toContain('जन्म तिथि');
    expect(await athleteCount()).toBe(before);
  });

  it('refuses a file with problems unless partial import is confirmed, then imports atomically', async () => {
    const before = await athleteCount();
    const file = csvFile([athleteRow('Gunjan Rathore', '03-07-2011', '9811100011'), athleteRow('Missing Sex', '03-07-2011', '9811100012', { sex: '' })]);
    const refused = await post('/api/v1/registry/import/athletes/commit', file);
    expect(refused.statusCode).toBe(422);
    expect(refused.json().code).toBe('import_has_errors');
    expect(await athleteCount()).toBe(before);

    const ok = await post('/api/v1/registry/import/athletes/commit', { ...file, acceptPartial: true });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ created: 1, skipped: 1, records: [{ row: 2 }] });
    expect(ok.json().records[0].humanId).toMatch(/^UPA-/);
    expect(await athleteCount()).toBe(before + 1);

    // The same file again: the imported athlete is now a possible duplicate of the registry.
    const rerun = (await post('/api/v1/registry/import/athletes/dry-run', file)).json();
    expect(rerun.errors.find((e: { row: number }) => e.row === 2)).toMatchObject({ code: 'possible_duplicate' });
  });

  it('reports missing required columns and refuses to commit', async () => {
    const file = csvFile([['Only Name']], ['name_en']);
    const r = (await post('/api/v1/registry/import/athletes/dry-run', file)).json();
    expect(r.missingColumns).toEqual(expect.arrayContaining(['date_of_birth', 'sex', 'institution_id', 'sport_code']));
    expect((await post('/api/v1/registry/import/athletes/commit', { ...file, acceptPartial: true })).statusCode).toBe(400);
  });

  it('reads an XLSX file with date cells and Hindi headers', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Data');
    ws.addRow(['नाम (अंग्रेज़ी)', 'जन्म तिथि', 'लिंग', 'संस्थान आईडी', 'खेल', 'स्क्वाड', 'अभिभावक का नाम', 'अभिभावक से संबंध', 'अभिभावक मोबाइल']);
    ws.addRow(['Drishti Kanaujia', new Date(Date.UTC(2012, 8, 9)), 'लड़की', head.institutionHumanId, head.sportCode, head.squadName, 'Ramesh Kanaujia', 'father', '9811100021']);
    const contentBase64 = Buffer.from(await wb.xlsx.writeBuffer()).toString('base64');
    const res = await post('/api/v1/registry/import/athletes/commit', { filename: 'athletes.xlsx', contentBase64 });
    expect(res.statusCode).toBe(200);
    const [row] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.id, res.json().records[0].id));
    expect(row).toMatchObject({ nameEn: 'Drishti Kanaujia', dateOfBirth: '2012-09-09', sex: 'F' });
  });

  it('imports 2,000 athletes in under two minutes', { timeout: 180_000 }, async () => {
    const gen = names();
    const rows: string[][] = [];
    for (let i = 0; i < 2000; i++) {
      const n = gen.next().value!;
      const dob = `${String(n.day).padStart(2, '0')}-${String(n.month).padStart(2, '0')}-${n.year}`;
      rows.push(athleteRow(n.name, dob, `7${String(300000000 + i * 37).padStart(9, '0')}`));
    }
    const before = await athleteCount();
    // The budget is the import's own work (API and embedded database share this worker process). Wall time
    // would also count waiting for the CPU while every other suite runs in parallel.
    const cpu = process.cpuUsage();
    const dry = (await post('/api/v1/registry/import/athletes/dry-run', csvFile(rows))).json();
    expect(dry.errors.slice(0, 3)).toEqual([]);
    const res = await post('/api/v1/registry/import/athletes/commit', csvFile(rows));
    const used = process.cpuUsage(cpu);
    const seconds = (used.user + used.system) / 1e6;
    expect(res.statusCode).toBe(200);
    expect(res.json().created).toBe(2000);
    expect(await athleteCount()).toBe(before + 2000);
    expect(new Set(res.json().records.map((r: { humanId: string }) => r.humanId)).size).toBe(2000);
    expect(seconds).toBeLessThan(120);
  });
});

describe('other kinds', () => {
  it('imports coaches, then squads that name them, then guardians and enrolments', async () => {
    const coaches = await post('/api/v1/registry/import/coaches/commit', {
      filename: 'coaches.csv',
      contentBase64: Buffer.from(
        toCsv([
          ['name_en', 'phone', 'sex', 'employment_type', 'institution_id', 'sport_codes', 'qualification', 'qualification_year'],
          ['Imported Coach', '9822200001', 'M', 'Part time', head.institutionHumanId, head.sportCode, 'NIS Certificate', '2019'],
        ]),
      ).toString('base64'),
    });
    expect(coaches.statusCode).toBe(200);
    const coachHumanId = coaches.json().records[0].humanId;

    const squads = await post('/api/v1/registry/import/squads/commit', {
      filename: 'squads.csv',
      contentBase64: Buffer.from(
        toCsv([
          ['institution_id', 'sport_code', 'name', 'age_band', 'coach_ids', 'timetable'],
          [head.institutionHumanId, head.sportCode, 'Imported U14', 'U14', coachHumanId, 'Mon 06:00 90; Thursday 06:30 75'],
        ]),
      ).toString('base64'),
    });
    expect(squads.statusCode).toBe(200);
    const [squad] = await h.handle.db.select().from(s.squads).where(eq(s.squads.id, squads.json().records[0].id));
    expect(squad!.timetable).toEqual([
      { weekday: 1, start: '06:00', minutes: 90 },
      { weekday: 4, start: '06:30', minutes: 75 },
    ]);

    const athlete = (
      await post('/api/v1/registry/import/athletes/commit', csvFile([athleteRow('Saumya Bisht', '20-11-2010', '9811100031')]))
    ).json().records[0];
    const guardians = await post('/api/v1/registry/import/guardians/commit', {
      filename: 'guardians.csv',
      contentBase64: Buffer.from(
        toCsv([
          ['athlete_id', 'name', 'relationship', 'phone', 'primary'],
          [athlete.humanId, 'Kamla Bisht', 'mother', '9811100032', 'no'],
          [athlete.humanId, 'Duplicate', 'father', '9811100031', 'no'],
        ]),
      ).toString('base64'),
    });
    expect(guardians.json().code).toBe('import_has_errors');

    const second = await h.handle.db
      .select({ id: s.sports.id, code: s.sports.code })
      .from(s.institutionSports)
      .innerJoin(s.sports, eq(s.sports.id, s.institutionSports.sportId))
      .where(eq(s.institutionSports.institutionId, head.institutionId));
    const otherSport = second.find((x) => x.id !== head.sportId);
    if (otherSport) {
      const enrol = await post('/api/v1/registry/import/enrolments/commit', {
        filename: 'enrolments.csv',
        contentBase64: Buffer.from(
          toCsv([
            ['athlete_id', 'institution_id', 'sport_code', 'start_on', 'primary'],
            [athlete.humanId, head.institutionHumanId, otherSport.code, '01-12-2026', 'no'],
            [athlete.humanId, head.institutionHumanId, head.sportCode, '01-12-2026', 'yes'],
          ]),
        ).toString('base64'),
        acceptPartial: true,
      });
      expect(enrol.json()).toMatchObject({ created: 1, skipped: 1 });
    }
  });
});
