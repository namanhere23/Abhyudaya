import { and, asc, count, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  isMinor,
  phoneticKey,
  searchText,
  type AthleteInput,
  type AthleteUpdate,
  type ConsentStatus,
  type GuardianInput,
  type Sex,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { NotFoundError, PreconditionFailedError, RuleViolationError } from '../../lib/errors';
import { maskFields } from '../../policy/masking';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { assertPlacement, assertReasonCode, todayIst } from './common';
import type { ConsentService, VerifiedOtp } from './consent';
import type { DuplicateService } from './duplicates';
import type { EnrolmentService } from './enrolments';
import { issueHumanId } from './ids';
import { decodeOffset, encodeOffset, likeTerm } from './paging';
import type { QrService } from './qr';

export interface AthleteListQuery {
  q?: string;
  sportId?: string;
  institutionId?: string;
  districtId?: string;
  squadId?: string;
  coachId?: string;
  sex?: Sex;
  ageMin?: number;
  ageMax?: number;
  status?: 'active' | 'exited' | 'merged';
  consent?: ConsentStatus;
  limit: number;
  cursor?: string;
}

const nameFields = (nameEn: string, nameHi: string | null | undefined) => ({
  nameEn: nameEn.trim(),
  nameHi: nameHi?.trim() || null,
  nameKey: phoneticKey(nameEn),
  searchText: [searchText(nameEn), nameHi ? searchText(nameHi) : ''].join(' ').trim(),
});

/** Athlete registry (PRD FR-REG-01…03): records, guardians, permanent IDs, duplicates and merges. */
export class AthleteService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly consent: ConsentService,
    private readonly duplicates: DuplicateService,
    private readonly enrolments: EnrolmentService,
    private readonly qr: QrService,
  ) {}

  /* ---------------------------------- search ---------------------------------- */

  async list(user: AuthUser, q: AthleteListQuery) {
    const a = s.athletes;
    const activeIn = (cond: SQL) =>
      sql`exists (select 1 from enrolments e where e.athlete_id = ${a.id} and e.status = 'active' and e.deleted_at is null and ${cond})`;
    const where: SQL[] = [await this.policy.athleteFilter(user, 'athletes.view'), isNull(a.deletedAt)];
    where.push(eq(a.status, q.status ?? 'active'));
    if (q.q) {
      const folded = likeTerm(searchText(q.q));
      where.push(
        or(
          ilike(a.humanId, `${likeTerm(q.q.toUpperCase())}%`),
          folded ? ilike(a.searchText, `%${folded}%`) : undefined,
        )!,
      );
    }
    if (q.sportId) where.push(activeIn(sql`e.sport_id = ${q.sportId}`));
    if (q.institutionId) where.push(activeIn(sql`e.institution_id = ${q.institutionId}`));
    if (q.squadId) where.push(activeIn(sql`e.squad_id = ${q.squadId}`));
    if (q.districtId)
      where.push(
        activeIn(
          sql`e.institution_id in (select i.id from institutions i where i.district_id = ${q.districtId})`,
        ),
      );
    if (q.coachId)
      where.push(
        activeIn(sql`e.squad_id in (select sc.squad_id from squad_coaches sc where sc.coach_id = ${q.coachId}
          and sc.valid_from <= current_date and (sc.valid_to is null or sc.valid_to >= current_date))`),
      );
    if (q.sex) where.push(eq(a.sex, q.sex));
    if (q.consent) where.push(eq(a.consentStatus, q.consent));
    if (q.ageMin !== undefined)
      where.push(sql`date_part('year', age(current_date, ${a.dateOfBirth})) >= ${q.ageMin}`);
    if (q.ageMax !== undefined)
      where.push(sql`date_part('year', age(current_date, ${a.dateOfBirth})) <= ${q.ageMax}`);
    const offset = decodeOffset(q.cursor);
    const [rows, totals] = await Promise.all([
      this.db
        .select({
          id: a.id,
          humanId: a.humanId,
          nameEn: a.nameEn,
          nameHi: a.nameHi,
          dateOfBirth: a.dateOfBirth,
          sex: a.sex,
          status: a.status,
          consentStatus: a.consentStatus,
          institutionId: a.primaryInstitutionId,
          institutionName: s.institutions.name,
          sportId: a.primarySportId,
          sportName: s.sports.name,
          sportNameHi: s.sports.nameHi,
          squadName: sql<string | null>`(select q.name from enrolments e join squads q on q.id = e.squad_id
            where e.athlete_id = ${a.id} and e.status = 'active' and e.is_primary and e.deleted_at is null limit 1)`,
        })
        .from(a)
        .leftJoin(s.institutions, eq(s.institutions.id, a.primaryInstitutionId))
        .leftJoin(s.sports, eq(s.sports.id, a.primarySportId))
        .where(and(...where))
        .orderBy(asc(a.nameEn), asc(a.humanId))
        .limit(q.limit)
        .offset(offset),
      this.db
        .select({ total: count() })
        .from(a)
        .where(and(...where)) as Promise<{ total: number }[]>,
    ]);
    const total = totals[0]?.total ?? 0;
    return {
      items: rows,
      total,
      nextCursor: offset + rows.length < total ? encodeOffset(offset + rows.length) : null,
    };
  }

  /* ---------------------------------- profile ---------------------------------- */

  async get(user: AuthUser, id: string) {
    await this.policy.assertAthlete(user, 'athletes.view', id);
    const [row] = await this.db
      .select({
        athlete: s.athletes,
        institutionName: s.institutions.name,
        institutionNameHi: s.institutions.nameHi,
        sportName: s.sports.name,
        sportNameHi: s.sports.nameHi,
        homeDistrictName: sql<
          string | null
        >`(select d.name from districts d where d.id = ${s.athletes.homeDistrictId})`,
      })
      .from(s.athletes)
      .leftJoin(s.institutions, eq(s.institutions.id, s.athletes.primaryInstitutionId))
      .leftJoin(s.sports, eq(s.sports.id, s.athletes.primarySportId))
      .where(eq(s.athletes.id, id));
    if (!row) throw new NotFoundError('Athlete');
    const a = row.athlete;
    const selfAccess = user.role === 'athlete' || user.role === 'guardian';
    const [guardianRows, enrolments, consents] = await Promise.all([
      this.db
        .select({
          id: s.guardians.id,
          name: s.guardians.name,
          nameHi: s.guardians.nameHi,
          relationship: s.guardians.relationship,
          phone: s.guardians.phone,
          isPrimary: s.guardians.isPrimary,
        })
        .from(s.guardians)
        .where(and(eq(s.guardians.athleteId, id), isNull(s.guardians.deletedAt)))
        .orderBy(sql`${s.guardians.isPrimary} desc`, asc(s.guardians.name)),
      this.enrolments.history(id),
      this.consent.history(id),
    ]);
    const guardians = await Promise.all(
      guardianRows.map((g) => maskFields(this.policy, user, 'guardian', g, { selfAccess })),
    );
    const core = await maskFields(
      this.policy,
      user,
      'athlete',
      {
        id: a.id,
        humanId: a.humanId,
        nameEn: a.nameEn,
        nameHi: a.nameHi,
        dateOfBirth: a.dateOfBirth,
        sex: a.sex,
        photoUrl: a.photoUrl,
        phone: a.phone,
        email: a.email,
        homeDistrictId: a.homeDistrictId,
        homeDistrictName: row.homeDistrictName,
        paraClassification: a.paraClassification,
        school: a.school,
        schoolClass: a.schoolClass,
        externalIds: a.externalIds,
        status: a.status,
        mergedIntoId: a.mergedIntoId,
        consentStatus: a.consentStatus,
        consentPurposes: a.consentPurposes,
        institutionId: a.primaryInstitutionId,
        institutionName: row.institutionName,
        institutionNameHi: row.institutionNameHi,
        sportId: a.primarySportId,
        sportName: row.sportName,
        sportNameHi: row.sportNameHi,
        version: a.version,
        createdAt: a.createdAt.toISOString(),
      },
      { selfAccess },
    );
    return {
      ...core, guardians, enrolments, consents,
      qrPayload: this.qr.payload(a.humanId),
      journeyUrl: this.qr.journeyUrl(a.humanId),
    };
  }

  /* ---------------------------------- create ---------------------------------- */

  async checkDuplicates(
    user: AuthUser,
    input: Pick<
      AthleteInput,
      'nameEn' | 'nameHi' | 'dateOfBirth' | 'sex' | 'institutionId' | 'phone' | 'guardians'
    >,
  ) {
    const [inst] = await this.db
      .select({ d: s.institutions.districtId })
      .from(s.institutions)
      .where(eq(s.institutions.id, input.institutionId));
    const matches = await this.duplicates.find({
      nameEn: input.nameEn,
      nameHi: input.nameHi,
      dateOfBirth: input.dateOfBirth,
      sex: input.sex,
      districtId: inst?.d ?? null,
      phones: [input.phone, ...input.guardians.map((g) => g.phone)],
    });
    return this.duplicates.view(user, matches);
  }

  /** Registers an athlete: permanent ID, guardians, first enrolment and consent, in one transaction. */
  async create(user: AuthUser, input: AthleteInput, now = new Date()) {
    // The consent code is checked first: a wrong guess must be counted even though the request fails.
    const otp = await this.consent.verifyOtp(input.consent);
    return this.db.transaction((tx) => this.createIn(user, input, tx, { now, otp }));
  }

  /**
   * The registration itself, inside the caller's transaction. Bulk import resolves placement and duplicates
   * for the whole file up front and says so, which keeps a 2,000-row file well under two minutes.
   */
  async createIn(
    user: AuthUser,
    input: AthleteInput,
    tx: DbOrTx,
    opts: { now?: Date; prechecked?: boolean; otp?: VerifiedOtp | null } = {},
  ) {
    const now = opts.now ?? new Date();
    {
      // Placement is checked before anything is written so a bad institution or squad fails fast.
      if (!opts.prechecked) await assertPlacement(this.policy, user, input, tx);
      const [inst] = await tx
        .select({ d: s.institutions.districtId })
        .from(s.institutions)
        .where(eq(s.institutions.id, input.institutionId));
      const matches = opts.prechecked
        ? []
        : await this.duplicates.find(
            {
              nameEn: input.nameEn,
              nameHi: input.nameHi,
              dateOfBirth: input.dateOfBirth,
              sex: input.sex,
              districtId: inst!.d,
              phones: [input.phone, ...input.guardians.map((g) => g.phone)],
            },
            tx,
          );
      if (matches.length && !input.duplicateOverride)
        throw new RuleViolationError(
          'possible_duplicate',
          `Possible duplicate of ${matches.map((m) => m.candidate.humanId).join(', ')}: merge, or confirm with a reason`,
          matches.map((m) => ({ path: 'duplicateOverride', message: m.candidate.humanId })),
        );
      if (matches.length)
        await assertReasonCode(
          tx,
          'duplicate_override',
          input.duplicateOverride!.reasonCode,
          'duplicateOverride.reasonCode',
        );

      const [athlete] = await tx
        .insert(s.athletes)
        .values({
          humanId: await issueHumanId(tx, 'athlete', now),
          ...nameFields(input.nameEn, input.nameHi),
          dateOfBirth: input.dateOfBirth,
          sex: input.sex,
          photoUrl: input.photoUrl ?? null,
          phone: input.phone ?? null,
          email: input.email ?? null,
          homeDistrictId: input.homeDistrictId ?? null,
          paraClassification: input.paraClassification ?? null,
          school: input.school ?? null,
          schoolClass: input.schoolClass ?? null,
          externalIds: input.externalIds ?? {},
          primaryInstitutionId: input.institutionId,
          primarySportId: input.sportId,
          trainingStartedOn: input.enrolledOn ?? todayIst(now),
          createdBy: user.userId,
          isDemo: user.demo,
        })
        .returning();
      const id = athlete!.id;
      if (input.guardians.length)
        await tx.insert(s.guardians).values(input.guardians.map((g) => this.guardianValues(id, g)));
      await this.enrolments.add(
        user,
        id,
        {
          institutionId: input.institutionId,
          sportId: input.sportId,
          squadId: input.squadId ?? null,
          isPrimary: true,
          residential: input.residential,
          startOn: input.enrolledOn ?? todayIst(now),
        },
        tx,
        { prechecked: opts.prechecked },
      );
      if (input.consent) await this.consent.record(user, id, input.consent, opts.otp ?? null, tx);
      for (const m of matches)
        await tx.insert(s.duplicateDecisions).values({
          athleteId: id,
          candidateAthleteId: m.candidate.id,
          score: m.score,
          decision: 'override',
          reason: [input.duplicateOverride!.reasonCode, input.duplicateOverride!.note]
            .filter(Boolean)
            .join(': '),
          decidedBy: user.userId,
        });
      return { id, humanId: athlete!.humanId };
    }
  }

  private guardianValues(athleteId: string, g: GuardianInput) {
    return {
      athleteId,
      name: g.name.trim(),
      nameHi: g.nameHi?.trim() || null,
      relationship: g.relationship.trim(),
      phone: g.phone,
      isPrimary: g.isPrimary,
    };
  }

  /* ---------------------------------- update ---------------------------------- */

  /** `ex`: run inside the caller's transaction (an approved profile correction is applied with its decision). */
  async update(user: AuthUser, id: string, patch: AthleteUpdate, ex?: DbOrTx) {
    const run = async (tx: DbOrTx) => {
      await this.policy.assertAthlete(user, 'athletes.manage', id, tx);
      const [cur] = await tx.select().from(s.athletes).where(eq(s.athletes.id, id));
      if (!cur || cur.version !== patch.version) throw new PreconditionFailedError();
      const { version, nameEn, nameHi, ...rest } = patch;
      const names =
        nameEn !== undefined || nameHi !== undefined
          ? nameFields(nameEn ?? cur.nameEn, nameHi === undefined ? cur.nameHi : nameHi)
          : {};
      if (patch.dateOfBirth && isMinor(patch.dateOfBirth) && !(await this.guardianCount(id, tx)))
        throw new RuleViolationError(
          'guardian_required',
          'Add a guardian first: the new date of birth makes the athlete a minor',
          [{ path: 'dateOfBirth', message: 'A guardian is required for athletes under 18' }],
        );
      const [row] = await tx
        .update(s.athletes)
        .set({ ...rest, ...names, updatedAt: new Date() })
        .where(and(eq(s.athletes.id, id), eq(s.athletes.version, version)))
        .returning({ id: s.athletes.id, version: s.athletes.version });
      if (!row) throw new PreconditionFailedError();
      return row;
    };
    return ex ? run(ex) : this.db.transaction(run);
  }

  private async guardianCount(athleteId: string, ex: DbOrTx) {
    const rows = await ex
      .select({ n: count() })
      .from(s.guardians)
      .where(and(eq(s.guardians.athleteId, athleteId), isNull(s.guardians.deletedAt)));
    return rows[0]?.n ?? 0;
  }

  async addGuardian(user: AuthUser, athleteId: string, g: GuardianInput) {
    return this.db.transaction((tx) => this.addGuardianIn(user, athleteId, g, tx));
  }

  async addGuardianIn(user: AuthUser, athleteId: string, g: GuardianInput, tx: DbOrTx) {
    {
      await this.policy.assertAthlete(user, 'athletes.manage', athleteId, tx);
      if (g.isPrimary)
        await tx.update(s.guardians).set({ isPrimary: false }).where(eq(s.guardians.athleteId, athleteId));
      const [row] = await tx
        .insert(s.guardians)
        .values(this.guardianValues(athleteId, g))
        .returning({ id: s.guardians.id });
      return row!;
    }
  }

  async updateGuardian(user: AuthUser, athleteId: string, guardianId: string, g: GuardianInput) {
    return this.db.transaction(async (tx) => {
      await this.policy.assertAthlete(user, 'athletes.manage', athleteId, tx);
      if (g.isPrimary)
        await tx
          .update(s.guardians)
          .set({ isPrimary: false })
          .where(and(eq(s.guardians.athleteId, athleteId), sql`${s.guardians.id} <> ${guardianId}`));
      const [row] = await tx
        .update(s.guardians)
        .set({ ...this.guardianValues(athleteId, g), updatedAt: new Date() })
        .where(
          and(
            eq(s.guardians.id, guardianId),
            eq(s.guardians.athleteId, athleteId),
            isNull(s.guardians.deletedAt),
          ),
        )
        .returning({ id: s.guardians.id });
      if (!row) throw new NotFoundError('Guardian');
      return row;
    });
  }

  /** Soft delete; a minor always keeps at least one guardian (FR-REG-01). */
  async removeGuardian(user: AuthUser, athleteId: string, guardianId: string) {
    return this.db.transaction(async (tx) => {
      await this.policy.assertAthlete(user, 'athletes.manage', athleteId, tx);
      const [a] = await tx
        .select({ dob: s.athletes.dateOfBirth })
        .from(s.athletes)
        .where(eq(s.athletes.id, athleteId));
      if (isMinor(a!.dob) && (await this.guardianCount(athleteId, tx)) <= 1)
        throw new RuleViolationError('guardian_required', 'A minor must keep at least one guardian');
      const [row] = await tx
        .update(s.guardians)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(s.guardians.id, guardianId),
            eq(s.guardians.athleteId, athleteId),
            isNull(s.guardians.deletedAt),
          ),
        )
        .returning({ id: s.guardians.id });
      if (!row) throw new NotFoundError('Guardian');
    });
  }

  /* ---------------------------------- merge ---------------------------------- */

  /**
   * Merges a duplicate registration into the record that stays. Only a record without measurements can be
   * merged (results are append-only and never re-pointed); its ID stays reserved and resolves to the target.
   */
  async merge(user: AuthUser, sourceId: string, intoId: string, note?: string) {
    if (sourceId === intoId)
      throw new RuleViolationError('same_record', 'Choose a different record to merge into');
    return this.db.transaction(async (tx) => {
      await this.policy.assertAthlete(user, 'athletes.manage', sourceId, tx);
      await this.policy.assertAthlete(user, 'athletes.manage', intoId, tx);
      const [target] = await tx
        .select({ status: s.athletes.status })
        .from(s.athletes)
        .where(eq(s.athletes.id, intoId));
      if (target?.status === 'merged')
        throw new RuleViolationError(
          'target_merged',
          'That record was itself merged; choose the record it was merged into',
        );
      const history = (await tx.execute(sql`
        select (select count(*) from results where athlete_id = ${sourceId})
             + (select count(*) from attendance where athlete_id = ${sourceId})
             + (select count(*) from competition_results where athlete_id = ${sourceId}) as n`)) as unknown as {
        rows: { n: string | number }[];
      };
      if (Number(history.rows[0]!.n) > 0)
        throw new RuleViolationError(
          'has_history',
          'This record already has training or results: keep both and confirm they are different, or ask the data team',
        );
      const targetPhones = new Set(
        (
          await tx
            .select({ p: s.guardians.phone })
            .from(s.guardians)
            .where(and(eq(s.guardians.athleteId, intoId), isNull(s.guardians.deletedAt)))
        ).map((g) => g.p),
      );
      const sourceGuardians = await tx
        .select()
        .from(s.guardians)
        .where(and(eq(s.guardians.athleteId, sourceId), isNull(s.guardians.deletedAt)));
      for (const g of sourceGuardians) {
        if (targetPhones.has(g.phone)) continue;
        await tx
          .update(s.guardians)
          .set({ athleteId: intoId, isPrimary: false, updatedAt: new Date() })
          .where(eq(s.guardians.id, g.id));
      }
      await tx
        .update(s.enrolments)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(s.enrolments.athleteId, sourceId));
      await tx
        .update(s.athletes)
        .set({ status: 'merged', mergedIntoId: intoId, updatedAt: new Date() })
        .where(eq(s.athletes.id, sourceId));
      await tx.insert(s.duplicateDecisions).values({
        athleteId: sourceId,
        candidateAthleteId: intoId,
        score: 0,
        decision: 'merged',
        reason: note?.trim() || 'merged',
        decidedBy: user.userId,
      });
      return { id: intoId };
    });
  }

  /* ------------------------------------ QR ------------------------------------ */

  /** Resolves a scanned card to an athlete in the caller's scope (404 for forged cards or out-of-scope). */
  async byQr(user: AuthUser, payload: string) {
    const humanId = this.qr.verify(payload);
    if (!humanId) throw new NotFoundError('Card');
    const filter = await this.policy.athleteFilter(user, 'athletes.view');
    const [row] = await this.db
      .select({ id: s.athletes.id, status: s.athletes.status, mergedIntoId: s.athletes.mergedIntoId })
      .from(s.athletes)
      .where(and(eq(s.athletes.humanId, humanId), filter));
    if (!row) throw new NotFoundError('Athlete');
    const id = row.status === 'merged' && row.mergedIntoId ? row.mergedIntoId : row.id;
    if (id !== row.id) await this.policy.assertAthlete(user, 'athletes.view', id);
    return { id, humanId, journeyUrl: this.qr.journeyUrl(humanId) };
  }

  async cardData(user: AuthUser, id: string) {
    await this.policy.assertAthlete(user, 'athletes.view', id);
    const [row] = await this.db
      .select({ a: s.athletes, inst: s.institutions, sport: s.sports })
      .from(s.athletes)
      .leftJoin(s.institutions, eq(s.institutions.id, s.athletes.primaryInstitutionId))
      .leftJoin(s.sports, eq(s.sports.id, s.athletes.primarySportId))
      .where(eq(s.athletes.id, id));
    const { a, inst, sport } = row!;
    return {
      kind: 'athlete' as const,
      humanId: a.humanId,
      nameEn: a.nameEn,
      nameHi: a.nameHi,
      dateOfBirth: a.dateOfBirth,
      sex: a.sex,
      sport: sport ? { en: sport.name, hi: sport.nameHi } : null,
      institution: inst ? { en: inst.name, hi: inst.nameHi } : null,
      qrPayload: this.qr.journeyUrl(a.humanId),
    };
  }
}
