import { and, inArray, isNull, sql } from 'drizzle-orm';
import {
  athleteInputSchema,
  coachInputSchema,
  EMPLOYMENT_TYPES,
  guardianInputSchema,
  prepareSubject,
  scorePair,
  squadInputSchema,
  type DuplicateConfig,
  type DuplicateSubject,
  type PreparedSubject,
} from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { AuthUser } from '../../../policy/types';
import type { AthleteService } from '../athletes';
import type { CoachService } from '../coaches';
import { todayIst } from '../common';
import type { DuplicateService } from '../duplicates';
import type { EnrolmentService } from '../enrolments';
import type { SquadService } from '../squads';
import {
  parseDate,
  parseInt0,
  parseList,
  parsePhone,
  parseSex,
  parseTimetable,
  parseYesNo,
  RowReader,
  type CellError,
  type Row,
} from './cells';
import { squadKey, type ImportContext } from './context';
import type { ImportKind } from './columns';

/** A checked row, ready to write inside the commit transaction. */
export interface RowPlan {
  row: number;
  apply(tx: DbOrTx): Promise<{ id: string; humanId?: string }>;
}

export interface PlanDeps {
  user: AuthUser;
  ctx: ImportContext;
  athletes: AthleteService;
  coaches: CoachService;
  squads: SquadService;
  enrolments: EnrolmentService;
  duplicates: DuplicateService;
}

type Planner = (
  rows: Row[],
  deps: PlanDeps,
  ex: DbOrTx,
) => Promise<{ plans: RowPlan[]; errors: CellError[] }>;

/** Zod field path → template column, so a schema-level failure still points at a cell. */
const PATH_COLUMN: Record<string, string> = {
  nameEn: 'name_en',
  nameHi: 'name_hi',
  name: 'name',
  dateOfBirth: 'date_of_birth',
  phone: 'phone',
  email: 'email',
  paraClassification: 'para_classification',
  school: 'school',
  schoolClass: 'class',
  'guardians.0.name': 'guardian_name',
  'guardians.0.relationship': 'guardian_relationship',
  'guardians.0.phone': 'guardian_phone',
  guardians: 'guardian_name',
  relationship: 'relationship',
  qualifications: 'qualification',
  timetable: 'timetable',
};

function schemaErrors(rd: RowReader, issues: { path: PropertyKey[]; message: string }[], fallback: string) {
  for (const i of issues) {
    const path = i.path.map(String).join('.');
    const column = PATH_COLUMN[path] ?? PATH_COLUMN[String(i.path[0])] ?? fallback;
    rd.fail(column, path === 'guardians' ? 'guardian_required' : 'invalid', { detail: i.message });
  }
}

/** Institution, sport and optional squad cells → ids within the user's scope. */
function placement(rd: RowReader, ctx: ImportContext) {
  const instId = rd.text('institution_id', { required: true });
  const sportCode = rd.text('sport_code', { required: true });
  const squadName = rd.text('squad', { max: 120 });
  const inst = instId ? ctx.institutions.get(instId.toUpperCase()) : undefined;
  const sportId = sportCode ? ctx.sports.get(sportCode.toUpperCase()) : undefined;
  if (instId && !inst) rd.fail('institution_id', 'unknown_institution', { value: instId });
  if (sportCode && !sportId) rd.fail('sport_code', 'unknown_sport', { value: sportCode });
  if (!inst || !sportId) return null;
  if (!inst.sports.has(sportId)) {
    rd.fail('sport_code', 'sport_not_offered', { value: sportCode! });
    return null;
  }
  let squadId: string | null = null;
  if (squadName) {
    squadId = ctx.squads.get(squadKey(inst.id, sportId, squadName)) ?? null;
    if (!squadId) rd.fail('squad', 'unknown_squad', { value: squadName });
  } else if (ctx.squadRequired) rd.fail('squad', 'squad_required');
  return { institutionId: inst.id, districtId: inst.districtId, sportId, squadId };
}

/* ---------------------------------- athletes ---------------------------------- */

/** Prepared people indexed by birth year and phone, so a 2,000-row file compares only plausible pairs. */
class MatchIndex<T> {
  private byYear = new Map<number, { p: PreparedSubject; v: T }[]>();
  private byPhone = new Map<string, { p: PreparedSubject; v: T }[]>();
  add(subject: DuplicateSubject, v: T) {
    const e = { p: prepareSubject(subject), v };
    const y = Number(subject.dateOfBirth.slice(0, 4));
    (this.byYear.get(y) ?? this.byYear.set(y, []).get(y)!).push(e);
    for (const ph of e.p.phones) (this.byPhone.get(ph) ?? this.byPhone.set(ph, []).get(ph)!).push(e);
  }
  matches(subject: DuplicateSubject, cfg: DuplicateConfig): T[] {
    const a = prepareSubject(subject);
    const y = Number(subject.dateOfBirth.slice(0, 4));
    const seen = new Set<{ p: PreparedSubject; v: T }>();
    for (const list of [
      this.byYear.get(y - 1),
      this.byYear.get(y),
      this.byYear.get(y + 1),
      ...[...a.phones].map((ph) => this.byPhone.get(ph)),
    ])
      for (const e of list ?? []) seen.add(e);
    const out: T[] = [];
    for (const e of seen) {
      const m = scorePair(a, e.p, cfg);
      if (m && m.score >= cfg.threshold) out.push(e.v);
    }
    return out;
  }
}

const planAthletes: Planner = async (rows, d, ex) => {
  const errors: CellError[] = [];
  const parsed: {
    row: number;
    rd: RowReader;
    input: ReturnType<typeof athleteInputSchema.parse>;
    subject: DuplicateSubject;
  }[] = [];
  const today = todayIst();
  for (const r of rows) {
    const rd = new RowReader(r);
    const dob = rd.parse('date_of_birth', parseDate, { required: true });
    if (dob && dob > today) rd.fail('date_of_birth', 'future_date');
    const sex = rd.parse('sex', parseSex, { required: true });
    const place = placement(rd, d.ctx);
    const lgd = rd.text('home_district_lgd');
    const homeDistrictId = lgd ? d.ctx.districtsByLgd.get(lgd) : undefined;
    if (lgd && !homeDistrictId) rd.fail('home_district_lgd', 'unknown_district', { value: lgd });
    const guardianName = rd.text('guardian_name', { max: 120 });
    const guardianPhone = rd.parse('guardian_phone', parsePhone, { required: !!guardianName });
    const relationship = rd.text('guardian_relationship', { required: !!guardianName, max: 40 });
    const externalIds = Object.fromEntries(
      (['khelo_india_id', 'kirti_id', 'nsrs_id', 'apaar_id'] as const)
        .map((k) => [k.replace(/_id$/, ''), rd.text(k, { max: 40 })] as const)
        .filter(([, v]) => !!v),
    ) as Record<string, string>;
    const candidate = {
      nameEn: rd.text('name_en', { required: true, max: 120 }) ?? '',
      nameHi: rd.text('name_hi', { max: 120 }),
      dateOfBirth: dob ?? '',
      sex: sex ?? 'X',
      institutionId: place?.institutionId ?? '',
      sportId: place?.sportId ?? '',
      squadId: place?.squadId ?? null,
      residential: rd.parse('residential', parseYesNo) ?? false,
      enrolledOn: rd.parse('enrolled_on', parseDate) ?? undefined,
      phone: rd.parse('phone', parsePhone),
      email: rd.text('email', { max: 200 }),
      homeDistrictId: homeDistrictId ?? null,
      paraClassification: rd.text('para_classification', { max: 40 }),
      school: rd.text('school', { max: 160 }),
      schoolClass: rd.text('class', { max: 20 }),
      externalIds,
      guardians:
        guardianName && guardianPhone && relationship
          ? [{ name: guardianName, relationship, phone: guardianPhone, isPrimary: true }]
          : [],
      consent: null,
    };
    if (!rd.errors.length) {
      const res = athleteInputSchema.safeParse(candidate);
      if (res.success)
        parsed.push({
          row: r.row,
          rd,
          input: res.data,
          subject: {
            nameEn: res.data.nameEn,
            nameHi: res.data.nameHi,
            dateOfBirth: res.data.dateOfBirth,
            sex: res.data.sex,
            districtId: place!.districtId,
            phones: [res.data.phone, ...res.data.guardians.map((g) => g.phone)],
          },
        });
      else schemaErrors(rd, res.error.issues, 'name_en');
    }
    errors.push(...rd.errors);
  }

  // Duplicates: against the registry (statewide, as on the form) and against earlier rows of the same file.
  const cfg = await d.duplicates.settings(ex);
  const existing = new MatchIndex<string>();
  for (const a of await d.duplicates.pool(
    parsed.map((p) => p.subject),
    ex,
  ))
    existing.add(a, a.humanId);
  const inFile = new MatchIndex<number>();
  const plans: RowPlan[] = [];
  for (const p of parsed) {
    const db = existing.matches(p.subject, cfg);
    const file = inFile.matches(p.subject, cfg);
    inFile.add(p.subject, p.row);
    if (db.length)
      errors.push({
        row: p.row,
        column: 'name_en',
        code: 'possible_duplicate',
        params: { ids: db.slice(0, 3).join(', ') },
      });
    if (file.length)
      errors.push({
        row: p.row,
        column: 'name_en',
        code: 'duplicate_in_file',
        params: { rows: file.slice(0, 3).join(', ') },
      });
    if (db.length || file.length) continue;
    plans.push({ row: p.row, apply: (tx) => d.athletes.createIn(d.user, p.input, tx, { prechecked: true }) });
  }
  return { plans, errors };
};

/* ---------------------------------- guardians ---------------------------------- */

const planGuardians: Planner = async (rows, d, ex) => {
  const errors: CellError[] = [];
  const plans: RowPlan[] = [];
  const ids = [...d.ctx.athletes.values()];
  const taken = new Set<string>();
  if (ids.length) {
    const existing = await ex
      .select({ athleteId: s.guardians.athleteId, phone: s.guardians.phone })
      .from(s.guardians)
      .where(and(isNull(s.guardians.deletedAt), inArray(s.guardians.athleteId, ids)));
    for (const g of existing) taken.add(`${g.athleteId}|${g.phone.replace(/\D/g, '').slice(-10)}`);
  }
  for (const r of rows) {
    const rd = new RowReader(r);
    const humanId = rd.text('athlete_id', { required: true });
    const athleteId = humanId ? d.ctx.athletes.get(humanId.toUpperCase()) : undefined;
    if (humanId && !athleteId) rd.fail('athlete_id', 'unknown_athlete', { value: humanId });
    const phone = rd.parse('phone', parsePhone, { required: true });
    const res = guardianInputSchema.safeParse({
      name: rd.text('name', { required: true, max: 120 }) ?? '',
      nameHi: rd.text('name_hi', { max: 120 }),
      relationship: rd.text('relationship', { required: true, max: 40 }) ?? '',
      phone: phone ?? '',
      isPrimary: rd.parse('primary', parseYesNo) ?? false,
    });
    if (athleteId && phone) {
      const key = `${athleteId}|${phone}`;
      if (taken.has(key)) rd.fail('phone', 'guardian_exists');
      taken.add(key);
    }
    if (!rd.errors.length && !res.success) schemaErrors(rd, res.error.issues, 'name');
    if (!rd.errors.length && res.success)
      plans.push({ row: r.row, apply: (tx) => d.athletes.addGuardianIn(d.user, athleteId!, res.data, tx) });
    errors.push(...rd.errors);
  }
  return { plans, errors };
};

/* ---------------------------------- enrolments ---------------------------------- */

const planEnrolments: Planner = async (rows, d, ex) => {
  const errors: CellError[] = [];
  const plans: RowPlan[] = [];
  const ids = [...d.ctx.athletes.values()];
  const active = new Set<string>();
  if (ids.length) {
    const existing = await ex
      .select({ athleteId: s.enrolments.athleteId, sportId: s.enrolments.sportId })
      .from(s.enrolments)
      .where(
        and(
          isNull(s.enrolments.deletedAt),
          inArray(s.enrolments.athleteId, ids),
          sql`${s.enrolments.status} = 'active' and ${s.enrolments.isPrimary}`,
        ),
      );
    for (const e of existing) active.add(`${e.athleteId}|${e.sportId}`);
  }
  for (const r of rows) {
    const rd = new RowReader(r);
    const humanId = rd.text('athlete_id', { required: true });
    const athleteId = humanId ? d.ctx.athletes.get(humanId.toUpperCase()) : undefined;
    if (humanId && !athleteId) rd.fail('athlete_id', 'unknown_athlete', { value: humanId });
    const place = placement(rd, d.ctx);
    const startOn = rd.parse('start_on', parseDate, { required: true });
    const isPrimary = rd.parse('primary', parseYesNo) ?? true;
    const residential = rd.parse('residential', parseYesNo) ?? false;
    if (athleteId && place && isPrimary) {
      const key = `${athleteId}|${place.sportId}`;
      if (active.has(key)) rd.fail('sport_code', 'active_enrolment_exists');
      active.add(key);
    }
    if (!rd.errors.length) {
      const input = {
        institutionId: place!.institutionId,
        sportId: place!.sportId,
        squadId: place!.squadId,
        isPrimary,
        residential,
        startOn: startOn!,
      };
      plans.push({
        row: r.row,
        apply: (tx) => d.enrolments.add(d.user, athleteId!, input, tx, { prechecked: true }),
      });
    }
    errors.push(...rd.errors);
  }
  return { plans, errors };
};

/* ---------------------------------- coaches ---------------------------------- */

const planCoaches: Planner = async (rows, d, ex) => {
  const errors: CellError[] = [];
  const plans: RowPlan[] = [];
  const phones = new Set(
    (await ex.select({ phone: s.coaches.phone }).from(s.coaches).where(isNull(s.coaches.deletedAt))).map(
      (c) => c.phone.replace(/\D/g, '').slice(-10),
    ),
  );
  for (const r of rows) {
    const rd = new RowReader(r);
    const phone = rd.parse('phone', parsePhone, { required: true });
    if (phone && phones.has(phone)) rd.fail('phone', 'coach_exists');
    if (phone) phones.add(phone);
    const instId = rd.text('institution_id', { required: true });
    const inst = instId ? d.ctx.institutions.get(instId.toUpperCase()) : undefined;
    if (instId && !inst) rd.fail('institution_id', 'unknown_institution', { value: instId });
    const sportIds: string[] = [];
    for (const code of parseList(rd.text('sport_codes', { required: true }) ?? '')) {
      const id = d.ctx.sports.get(code.toUpperCase());
      if (id) sportIds.push(id);
      else rd.fail('sport_codes', 'unknown_sport', { value: code });
    }
    const employment = rd.text('employment_type', { required: true })?.toLowerCase().replace(/[\s-]/g, '_');
    if (employment && !(EMPLOYMENT_TYPES as readonly string[]).includes(employment))
      rd.fail('employment_type', 'invalid_choice', { options: EMPLOYMENT_TYPES.join(', ') });
    const qualification = rd.text('qualification', { max: 160 });
    const res = coachInputSchema.safeParse({
      nameEn: rd.text('name_en', { required: true, max: 120 }) ?? '',
      nameHi: rd.text('name_hi', { max: 120 }),
      phone: phone ?? '',
      email: rd.text('email', { max: 200 }),
      sex: rd.parse('sex', parseSex, { required: true }) ?? 'X',
      dateOfBirth: rd.parse('date_of_birth', parseDate),
      employmentType: employment,
      experienceYears: rd.parse('experience_years', (v) => parseInt0(v, 0, 60)) ?? 0,
      institutionId: inst?.id ?? '',
      sportIds,
      qualifications: qualification
        ? [
            {
              name: qualification,
              year: rd.parse('qualification_year', (v) => parseInt0(v, 1950, 2100)),
              issuer: rd.text('qualification_issuer', { max: 160 }),
            },
          ]
        : [],
      createLogin: rd.parse('create_login', parseYesNo) ?? false,
    });
    if (!rd.errors.length && !res.success) schemaErrors(rd, res.error.issues, 'name_en');
    if (!rd.errors.length && res.success)
      plans.push({ row: r.row, apply: (tx) => d.coaches.createIn(d.user, res.data, tx) });
    errors.push(...rd.errors);
  }
  return { plans, errors };
};

/* ---------------------------------- squads ---------------------------------- */

const planSquads: Planner = async (rows, d) => {
  const errors: CellError[] = [];
  const plans: RowPlan[] = [];
  const names = new Set(d.ctx.squads.keys());
  for (const r of rows) {
    const rd = new RowReader(r);
    const instId = rd.text('institution_id', { required: true });
    const inst = instId ? d.ctx.institutions.get(instId.toUpperCase()) : undefined;
    if (instId && !inst) rd.fail('institution_id', 'unknown_institution', { value: instId });
    const code = rd.text('sport_code', { required: true });
    const sportId = code ? d.ctx.sports.get(code.toUpperCase()) : undefined;
    if (code && !sportId) rd.fail('sport_code', 'unknown_sport', { value: code });
    else if (inst && sportId && !inst.sports.has(sportId))
      rd.fail('sport_code', 'sport_not_offered', { value: code! });
    const name = rd.text('name', { required: true, max: 120 });
    if (inst && sportId && name) {
      const key = squadKey(inst.id, sportId, name);
      if (names.has(key)) rd.fail('name', 'squad_exists');
      names.add(key);
    }
    const coachIds: string[] = [];
    for (const hid of parseList(rd.text('coach_ids') ?? '')) {
      const id = d.ctx.coaches.get(hid.toUpperCase());
      if (id) coachIds.push(id);
      else rd.fail('coach_ids', 'unknown_coach', { value: hid });
    }
    const res = squadInputSchema.safeParse({
      institutionId: inst?.id ?? '',
      sportId: sportId ?? '',
      name: name ?? '',
      ageBand: rd.text('age_band', { max: 20 }),
      coachIds,
      timetable: rd.parse('timetable', parseTimetable) ?? [],
    });
    if (!rd.errors.length && !res.success) schemaErrors(rd, res.error.issues, 'name');
    if (!rd.errors.length && res.success)
      plans.push({ row: r.row, apply: (tx) => d.squads.createIn(d.user, res.data, tx) });
    errors.push(...rd.errors);
  }
  return { plans, errors };
};

/** Results have their own planner (plan-results.ts): they need the assessment service, not the registry's. */
export const PLANNERS: Record<Exclude<ImportKind, 'results'>, Planner> = {
  athletes: planAthletes,
  guardians: planGuardians,
  enrolments: planEnrolments,
  coaches: planCoaches,
  squads: planSquads,
};
