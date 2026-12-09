import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  normalisePhone,
  phoneticKey,
  searchText,
  type CoachInput,
  type CoachUpdate,
  type EmploymentType,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import {
  NotFoundError,
  PreconditionFailedError,
  RuleViolationError,
  ValidationError,
} from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { issueHumanId } from './ids';
import { decodeOffset, encodeOffset, likeTerm } from './paging';
import type { QrService } from './qr';
import type { ConfigService } from '../config/service';

export interface CoachListQuery {
  q?: string;
  sportId?: string;
  districtId?: string;
  institutionId?: string;
  qualification?: string;
  employmentType?: EmploymentType;
  experienceMin?: number;
  active?: boolean;
  /** Only these coaches (the coaching module's category filter). */
  ids?: string[];
  limit: number;
  cursor?: string;
}

type Qualification = CoachInput['qualifications'][number];

/** Coach registry (PRD FR-REG-06): profile, sports, qualifications, dated assignments, permanent Coach ID. */
export class CoachService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly qr: QrService,
    private readonly config: ConfigService,
  ) {}

  async byQr(user: AuthUser, payload: string) {
    const humanId = this.qr.verify(payload);
    if (!humanId) throw new NotFoundError('Card');
    const c = s.coaches;
    const scope = await this.policy.coachFilter(user, 'coaches.view');
    const [row] = await this.db
      .select({ id: c.id, humanId: c.humanId })
      .from(c)
      .where(and(scope, isNull(c.deletedAt), eq(c.humanId, humanId)));
    if (!row) throw new NotFoundError('Card');
    return { ...row, journeyUrl: this.qr.journeyUrl(humanId) };
  }

  async list(user: AuthUser, q: CoachListQuery) {
    const c = s.coaches;
    const where: SQL[] = [await this.policy.coachFilter(user, 'coaches.view'), isNull(c.deletedAt)];
    where.push(eq(c.active, q.active ?? true));
    if (q.q) {
      const folded = likeTerm(searchText(q.q));
      where.push(
        or(
          ilike(c.humanId, `${likeTerm(q.q.toUpperCase())}%`),
          folded ? ilike(c.searchText, `%${folded}%`) : undefined,
        )!,
      );
    }
    if (q.sportId)
      where.push(
        sql`exists (select 1 from coach_sports x where x.coach_id = ${c.id} and x.sport_id = ${q.sportId})`,
      );
    if (q.institutionId) where.push(eq(c.primaryInstitutionId, q.institutionId));
    if (q.districtId)
      where.push(
        sql`${c.primaryInstitutionId} in (select i.id from institutions i where i.district_id = ${q.districtId})`,
      );
    if (q.qualification)
      where.push(
        sql`exists (select 1 from coach_qualifications x where x.coach_id = ${c.id} and x.name ilike ${`%${likeTerm(q.qualification)}%`})`,
      );
    if (q.employmentType) where.push(eq(c.employmentType, q.employmentType));
    if (q.experienceMin !== undefined) where.push(sql`${c.experienceYears} >= ${q.experienceMin}`);
    if (q.ids) where.push(q.ids.length ? inArray(c.id, q.ids) : sql`false`);
    const offset = decodeOffset(q.cursor);
    const [rows, totals] = await Promise.all([
      this.db
        .select({
          id: c.id,
          humanId: c.humanId,
          nameEn: c.nameEn,
          nameHi: c.nameHi,
          sex: c.sex,
          employmentType: c.employmentType,
          experienceYears: c.experienceYears,
          active: c.active,
          institutionId: c.primaryInstitutionId,
          institutionName: s.institutions.name,
          sportNames: sql<
            string[]
          >`array(select sp.name from coach_sports x join sports sp on sp.id = x.sport_id where x.coach_id = ${c.id} order by sp.name)`,
          squadCount: sql<number>`(select count(*)::int from squad_coaches sc where sc.coach_id = ${c.id}
            and sc.valid_from <= current_date and (sc.valid_to is null or sc.valid_to >= current_date))`,
          qualifications: sql<
            string[]
          >`array(select x.name from coach_qualifications x where x.coach_id = ${c.id} order by x.year desc nulls last)`,
        })
        .from(c)
        .innerJoin(s.institutions, eq(s.institutions.id, c.primaryInstitutionId))
        .where(and(...where))
        .orderBy(asc(c.nameEn))
        .limit(q.limit)
        .offset(offset),
      this.db
        .select({ total: count() })
        .from(c)
        .where(and(...where)),
    ]);
    const total = totals[0]?.total ?? 0;
    return {
      items: rows,
      total,
      nextCursor: offset + rows.length < total ? encodeOffset(offset + rows.length) : null,
    };
  }

  async get(user: AuthUser, id: string) {
    await this.policy.assertCoach(user, 'coaches.view', id);
    const [row] = await this.db
      .select({
        c: s.coaches,
        institutionName: s.institutions.name,
        institutionNameHi: s.institutions.nameHi,
      })
      .from(s.coaches)
      .innerJoin(s.institutions, eq(s.institutions.id, s.coaches.primaryInstitutionId))
      .where(eq(s.coaches.id, id));
    if (!row) throw new NotFoundError('Coach');
    const [sports, qualifications, assignments] = await Promise.all([
      this.db
        .select({ id: s.sports.id, name: s.sports.name, nameHi: s.sports.nameHi })
        .from(s.coachSports)
        .innerJoin(s.sports, eq(s.sports.id, s.coachSports.sportId))
        .where(eq(s.coachSports.coachId, id))
        .orderBy(asc(s.sports.name)),
      this.db
        .select({
          name: s.coachQualifications.name,
          issuer: s.coachQualifications.issuer,
          year: s.coachQualifications.year,
          level: s.coachQualifications.level,
          validUntil: s.coachQualifications.validUntil,
        })
        .from(s.coachQualifications)
        .where(eq(s.coachQualifications.coachId, id))
        .orderBy(desc(s.coachQualifications.year)),
      this.db
        .select({
          id: s.squadCoaches.id,
          squadId: s.squadCoaches.squadId,
          squadName: s.squads.name,
          institutionName: s.institutions.name,
          role: s.squadCoaches.role,
          validFrom: s.squadCoaches.validFrom,
          validTo: s.squadCoaches.validTo,
        })
        .from(s.squadCoaches)
        .innerJoin(s.squads, eq(s.squads.id, s.squadCoaches.squadId))
        .innerJoin(s.institutions, eq(s.institutions.id, s.squads.institutionId))
        .where(and(eq(s.squadCoaches.coachId, id), isNull(s.squadCoaches.deletedAt)))
        .orderBy(desc(s.squadCoaches.validFrom)),
    ]);
    const c = row.c;
    return {
      id: c.id,
      humanId: c.humanId,
      nameEn: c.nameEn,
      nameHi: c.nameHi,
      phone: c.phone,
      email: c.email,
      dateOfBirth: c.dateOfBirth,
      sex: c.sex,
      employmentType: c.employmentType,
      experienceYears: c.experienceYears,
      institutionId: c.primaryInstitutionId,
      institutionName: row.institutionName,
      institutionNameHi: row.institutionNameHi,
      photoUrl: c.photoUrl,
      bio: c.bio,
      active: c.active,
      joinedOn: c.joinedOn,
      hasLogin: !!c.userId,
      version: c.version,
      sports,
      qualifications,
      assignments,
      qrPayload: this.qr.payload(c.humanId),
      journeyUrl: this.qr.journeyUrl(c.humanId),
    };
  }

  /* ---------------------------------- write ---------------------------------- */

  private async assertInstitution(user: AuthUser, institutionId: string, ex: DbOrTx) {
    const filter = await this.policy.institutionFilter(user, 'coaches.manage', ex);
    const [inst] = await ex
      .select({ id: s.institutions.id })
      .from(s.institutions)
      .where(and(eq(s.institutions.id, institutionId), filter));
    if (!inst)
      throw new ValidationError('That institution is outside your area', [
        { path: 'institutionId', message: 'Choose an institution you manage' },
      ]);
  }

  private async setSports(coachId: string, sportIds: string[], ex: DbOrTx) {
    const ids = [...new Set(sportIds)];
    const known = await ex.select({ id: s.sports.id }).from(s.sports).where(inArray(s.sports.id, ids));
    if (known.length !== ids.length)
      throw new ValidationError('Unknown sport', [
        { path: 'sportIds', message: 'Choose sports from the list' },
      ]);
    await ex.delete(s.coachSports).where(eq(s.coachSports.coachId, coachId));
    await ex.insert(s.coachSports).values(ids.map((sportId) => ({ coachId, sportId })));
  }

  private async setQualifications(coachId: string, qs: Qualification[], ex: DbOrTx) {
    await ex.delete(s.coachQualifications).where(eq(s.coachQualifications.coachId, coachId));
    if (qs.length)
      await ex.insert(s.coachQualifications).values(
        qs.map((q) => ({
          coachId,
          name: q.name.trim(),
          issuer: q.issuer ?? null,
          year: q.year ?? null,
          level: q.level ?? null,
          validUntil: q.validUntil ?? null,
        })),
      );
  }

  /** A sign-in for the coach: links an existing user with this phone, or creates one; adds a coach position. */
  private async ensureLogin(coachId: string, input: CoachInput, ex: DbOrTx, demo: boolean) {
    const phone = normalisePhone(input.phone)!;
    let [user] = await ex.select().from(s.users).where(eq(s.users.phone, phone));
    if (!user)
      [user] = await ex
        .insert(s.users)
        .values({
          displayName: input.nameEn.trim(),
          displayNameHi: input.nameHi?.trim() || null,
          phone,
          requiresOtp: true,
          preferredLang: await this.config.get<'en' | 'hi'>('ui.default_language', ex),
          isDemo: demo,
        })
        .returning();
    const [inst] = await ex
      .select({ name: s.institutions.name })
      .from(s.institutions)
      .where(eq(s.institutions.id, input.institutionId));
    const [sport] = await ex
      .select({ name: s.sports.name, nameHi: s.sports.nameHi })
      .from(s.sports)
      .where(eq(s.sports.id, input.sportIds[0]!));
    const [existing] = await ex
      .select({ id: s.positions.id })
      .from(s.positions)
      .where(
        and(
          eq(s.positions.holderUserId, user!.id),
          eq(s.positions.role, 'coach'),
          eq(s.positions.scopeId, input.institutionId),
        ),
      );
    if (!existing)
      await ex.insert(s.positions).values({
        title: `Coach (${sport!.name}), ${inst!.name}`,
        titleHi: `प्रशिक्षक (${sport!.nameHi})`,
        role: 'coach',
        scopeLevel: 'institution',
        scopeId: input.institutionId,
        holderUserId: user!.id,
        isDemo: demo,
      });
    await ex.update(s.coaches).set({ userId: user!.id }).where(eq(s.coaches.id, coachId));
  }

  async create(user: AuthUser, input: CoachInput) {
    return this.db.transaction((tx) => this.createIn(user, input, tx));
  }

  async createIn(user: AuthUser, input: CoachInput, tx: DbOrTx) {
    {
      await this.assertInstitution(user, input.institutionId, tx);
      const phone = normalisePhone(input.phone)!;
      const [clash] = await tx
        .select({ humanId: s.coaches.humanId })
        .from(s.coaches)
        .where(
          and(
            sql`right(regexp_replace(${s.coaches.phone}, '\\D', '', 'g'), 10) = ${phone}`,
            isNull(s.coaches.deletedAt),
          ),
        );
      if (clash)
        throw new RuleViolationError(
          'coach_exists',
          `A coach with this mobile number is already registered (${clash.humanId})`,
          [{ path: 'phone', message: `Already registered as ${clash.humanId}` }],
        );
      const [row] = await tx
        .insert(s.coaches)
        .values({
          humanId: await issueHumanId(tx, 'coach'),
          nameEn: input.nameEn.trim(),
          nameHi: input.nameHi?.trim() || null,
          nameKey: phoneticKey(input.nameEn),
          searchText: [searchText(input.nameEn), input.nameHi ? searchText(input.nameHi) : '']
            .join(' ')
            .trim(),
          phone,
          email: input.email ?? null,
          dateOfBirth: input.dateOfBirth ?? null,
          sex: input.sex,
          employmentType: input.employmentType,
          experienceYears: input.experienceYears,
          primaryInstitutionId: input.institutionId,
          photoUrl: input.photoUrl ?? null,
          bio: input.bio ?? null,
          joinedOn: input.joinedOn ?? null,
          isDemo: user.demo,
        })
        .returning();
      await this.setSports(row!.id, input.sportIds, tx);
      await this.setQualifications(row!.id, input.qualifications, tx);
      if (input.createLogin) await this.ensureLogin(row!.id, input, tx, user.demo);
      return { id: row!.id, humanId: row!.humanId };
    }
  }

  async update(user: AuthUser, id: string, patch: CoachUpdate) {
    await this.policy.assertCoach(user, 'coaches.manage', id);
    return this.db.transaction(async (tx) => {
      const [cur] = await tx.select().from(s.coaches).where(eq(s.coaches.id, id));
      if (!cur || cur.version !== patch.version) throw new PreconditionFailedError();
      if (patch.institutionId) await this.assertInstitution(user, patch.institutionId, tx);
      const { version, sportIds, qualifications, institutionId, nameEn, nameHi, phone, ...rest } = patch;
      const names =
        nameEn !== undefined || nameHi !== undefined
          ? (() => {
              const en = nameEn ?? cur.nameEn;
              const hi = nameHi === undefined ? cur.nameHi : nameHi;
              return {
                nameEn: en,
                nameHi: hi,
                nameKey: phoneticKey(en),
                searchText: [searchText(en), hi ? searchText(hi) : ''].join(' ').trim(),
              };
            })()
          : {};
      const [row] = await tx
        .update(s.coaches)
        .set({
          ...rest,
          ...names,
          ...(phone ? { phone: normalisePhone(phone)! } : {}),
          ...(institutionId ? { primaryInstitutionId: institutionId } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(s.coaches.id, id), eq(s.coaches.version, version)))
        .returning({ id: s.coaches.id, version: s.coaches.version });
      if (!row) throw new PreconditionFailedError();
      if (sportIds) await this.setSports(id, sportIds, tx);
      if (qualifications) await this.setQualifications(id, qualifications, tx);
      return row;
    });
  }

  async cardData(user: AuthUser, id: string) {
    const c = await this.get(user, id);
    const sport = c.sports[0];
    return {
      kind: 'coach' as const,
      humanId: c.humanId,
      nameEn: c.nameEn,
      nameHi: c.nameHi,
      dateOfBirth: null,
      sex: c.sex,
      sport: sport ? { en: sport.name, hi: sport.nameHi } : null,
      institution: { en: c.institutionName, hi: c.institutionNameHi },
      qrPayload: this.qr.journeyUrl(c.humanId),
    };
  }
}
