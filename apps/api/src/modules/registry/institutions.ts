import { and, asc, count, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  facilityIndex,
  searchText,
  type ConditionScores,
  type FacilityRequirement,
  type InstitutionInput,
  type InstitutionUpdate,
  type InstitutionType,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { NotFoundError, PreconditionFailedError, ValidationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import { issueHumanId } from './ids';
import { decodeOffset, encodeOffset, likeTerm } from './paging';

type FacilityInput = {
  facilityTypeCode: string;
  count: number;
  condition: (typeof s.facilities.$inferSelect)['condition'];
  lastInspectedOn?: string | null;
  notes?: string | null;
};

export interface InstitutionListQuery {
  q?: string;
  districtId?: string;
  type?: InstitutionType;
  sportId?: string;
  limit: number;
  cursor?: string;
}

/** Institutions and their facility inventory (PRD FR-REG-05, Facility Index §15.9). */
export class InstitutionService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  /* ------------------------------ Facility Index ------------------------------ */

  /** Index per sport for each institution, from its inventory and the sport's requirements. */
  async facilityIndexes(institutionIds: string[], ex: DbOrTx = this.db) {
    const out = new Map<
      string,
      {
        sportId: string;
        sportCode: string;
        index: number | null;
        missing: string[];
        lines: ReturnType<typeof facilityIndex>['lines'];
      }[]
    >();
    if (!institutionIds.length) return out;
    const scores = await this.config.get<ConditionScores>('registry.facility_condition_scores');
    const [links, inventory, reqs] = await Promise.all([
      ex
        .select({
          institutionId: s.institutionSports.institutionId,
          sportId: s.sports.id,
          code: s.sports.code,
        })
        .from(s.institutionSports)
        .innerJoin(s.sports, eq(s.sports.id, s.institutionSports.sportId))
        .where(inArray(s.institutionSports.institutionId, institutionIds)),
      ex.select().from(s.facilities).where(inArray(s.facilities.institutionId, institutionIds)),
      ex.select().from(s.facilityRequirements),
    ]);
    const reqBySport = new Map<string, FacilityRequirement[]>();
    for (const r of reqs) reqBySport.set(r.sportId, [...(reqBySport.get(r.sportId) ?? []), r]);
    for (const l of links) {
      const result = facilityIndex(
        inventory.filter((i) => i.institutionId === l.institutionId),
        reqBySport.get(l.sportId) ?? [],
        scores,
      );
      out.set(l.institutionId, [
        ...(out.get(l.institutionId) ?? []),
        { sportId: l.sportId, sportCode: l.code, ...result },
      ]);
    }
    return out;
  }

  /* ---------------------------------- read ---------------------------------- */

  async list(user: AuthUser, q: InstitutionListQuery) {
    const i = s.institutions;
    const where: SQL[] = [
      await this.policy.institutionFilter(user, 'institutions.view'),
      isNull(i.deletedAt),
    ];
    if (q.q) {
      const term = likeTerm(searchText(q.q));
      where.push(
        or(
          ilike(i.humanId, `${likeTerm(q.q.toUpperCase())}%`),
          sql`lower(${i.name}) like ${`%${term}%`}`,
          ilike(i.nameHi, `%${likeTerm(q.q)}%`),
        )!,
      );
    }
    if (q.districtId) where.push(eq(i.districtId, q.districtId));
    if (q.type) where.push(eq(i.type, q.type));
    if (q.sportId)
      where.push(
        sql`exists (select 1 from institution_sports x where x.institution_id = ${i.id} and x.sport_id = ${q.sportId})`,
      );
    const offset = decodeOffset(q.cursor);
    const [rows, totals] = await Promise.all([
      this.db
        .select({
          id: i.id,
          humanId: i.humanId,
          name: i.name,
          nameHi: i.nameHi,
          type: i.type,
          districtId: i.districtId,
          districtName: s.districts.name,
          districtNameHi: s.districts.nameHi,
          active: i.active,
          athleteCount: sql<number>`(select count(distinct e.athlete_id)::int from enrolments e where e.institution_id = ${i.id} and e.status = 'active' and e.deleted_at is null)`,
          coachCount: sql<number>`(select count(*)::int from coaches c where c.primary_institution_id = ${i.id} and c.active and c.deleted_at is null)`,
        })
        .from(i)
        .innerJoin(s.districts, eq(s.districts.id, i.districtId))
        .where(and(...where))
        .orderBy(asc(i.name))
        .limit(q.limit)
        .offset(offset),
      this.db
        .select({ total: count() })
        .from(i)
        .where(and(...where)) as Promise<{ total: number }[]>,
    ]);
    const total = totals[0]?.total ?? 0;
    const indexes = await this.facilityIndexes(rows.map((r) => r.id));
    return {
      items: rows.map((r) => {
        const idx = (indexes.get(r.id) ?? []).map((x) => x.index).filter((x): x is number => x !== null);
        return {
          ...r,
          sportCodes: (indexes.get(r.id) ?? []).map((x) => x.sportCode),
          facilityIndex: idx.length ? Math.round(idx.reduce((a, b) => a + b, 0) / idx.length) : null,
        };
      }),
      total,
      nextCursor: offset + rows.length < total ? encodeOffset(offset + rows.length) : null,
    };
  }

  async get(user: AuthUser, id: string) {
    await this.policy.assertInstitution(user, 'institutions.view', id);
    const [row] = await this.db
      .select({
        institution: s.institutions,
        districtName: s.districts.name,
        districtNameHi: s.districts.nameHi,
        blockName: s.blocks.name,
      })
      .from(s.institutions)
      .innerJoin(s.districts, eq(s.districts.id, s.institutions.districtId))
      .leftJoin(s.blocks, eq(s.blocks.id, s.institutions.blockId))
      .where(eq(s.institutions.id, id));
    if (!row) throw new NotFoundError('Institution');
    const [facilities, squads, indexes] = await Promise.all([
      this.db
        .select({
          id: s.facilities.id,
          facilityTypeCode: s.facilities.facilityTypeCode,
          name: s.facilityTypes.name,
          nameHi: s.facilityTypes.nameHi,
          count: s.facilities.count,
          condition: s.facilities.condition,
          lastInspectedOn: s.facilities.lastInspectedOn,
          notes: s.facilities.notes,
        })
        .from(s.facilities)
        .innerJoin(s.facilityTypes, eq(s.facilityTypes.code, s.facilities.facilityTypeCode))
        .where(eq(s.facilities.institutionId, id))
        .orderBy(asc(s.facilityTypes.name)),
      this.db
        .select({
          id: s.squads.id,
          name: s.squads.name,
          sportId: s.squads.sportId,
          ageBand: s.squads.ageBand,
          active: s.squads.active,
          athleteCount: sql<number>`(select count(*)::int from enrolments e where e.squad_id = ${s.squads.id} and e.status = 'active' and e.deleted_at is null)`,
        })
        .from(s.squads)
        .where(and(eq(s.squads.institutionId, id), isNull(s.squads.deletedAt)))
        .orderBy(asc(s.squads.name)),
      this.facilityIndexes([id]),
    ]);
    const { institution: i } = row;
    return {
      id: i.id,
      humanId: i.humanId,
      name: i.name,
      nameHi: i.nameHi,
      type: i.type,
      districtId: i.districtId,
      districtName: row.districtName,
      districtNameHi: row.districtNameHi,
      blockId: i.blockId,
      blockName: row.blockName,
      address: i.address,
      latitude: i.latitude,
      longitude: i.longitude,
      capacity: i.capacity,
      defaultPresent: i.defaultPresent,
      active: i.active,
      version: i.version,
      sportIds: (indexes.get(id) ?? []).map((x) => x.sportId),
      facilityIndex: indexes.get(id) ?? [],
      facilities,
      squads,
    };
  }

  /* ---------------------------------- write ---------------------------------- */

  private async assertPlace(
    user: AuthUser,
    districtId: string,
    blockId: string | null | undefined,
    ex: DbOrTx,
  ) {
    if (!(await this.policy.containsNode(user, 'district', districtId)))
      throw new ValidationError('That district is outside your area', [
        { path: 'districtId', message: 'Choose a district in your area' },
      ]);
    if (blockId) {
      const [b] = await ex.select({ d: s.blocks.districtId }).from(s.blocks).where(eq(s.blocks.id, blockId));
      if (b?.d !== districtId)
        throw new ValidationError('The block is not in that district', [
          { path: 'blockId', message: 'Choose a block in the district' },
        ]);
    }
  }

  private async setSports(id: string, sportIds: string[], ex: DbOrTx) {
    await ex.delete(s.institutionSports).where(eq(s.institutionSports.institutionId, id));
    if (sportIds.length)
      await ex
        .insert(s.institutionSports)
        .values([...new Set(sportIds)].map((sportId) => ({ institutionId: id, sportId })));
  }

  async create(user: AuthUser, input: InstitutionInput) {
    return this.db.transaction(async (tx) => {
      await this.assertPlace(user, input.districtId, input.blockId, tx);
      const [row] = await tx
        .insert(s.institutions)
        .values({
          humanId: await issueHumanId(tx, 'institution'),
          name: input.name.trim(),
          nameHi: input.nameHi?.trim() || null,
          type: input.type,
          districtId: input.districtId,
          blockId: input.blockId ?? null,
          address: input.address ?? null,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          capacity: input.capacity ?? null,
          isDemo: user.demo,
        })
        .returning();
      await this.setSports(row!.id, input.sportIds, tx);
      return row!;
    });
  }

  async update(user: AuthUser, id: string, input: InstitutionUpdate) {
    await this.policy.assertInstitution(user, 'institutions.manage', id);
    return this.db.transaction(async (tx) => {
      const [cur] = await tx.select().from(s.institutions).where(eq(s.institutions.id, id));
      if (!cur) throw new NotFoundError('Institution');
      if (cur.version !== input.version) throw new PreconditionFailedError();
      const districtId = input.districtId ?? cur.districtId;
      if (input.districtId || input.blockId)
        await this.assertPlace(user, districtId, input.blockId ?? cur.blockId, tx);
      const { version: _v, sportIds, ...fields } = input;
      const [row] = await tx
        .update(s.institutions)
        .set({ ...fields, updatedAt: new Date() })
        .where(and(eq(s.institutions.id, id), eq(s.institutions.version, input.version)))
        .returning();
      if (!row) throw new PreconditionFailedError();
      if (sportIds) await this.setSports(id, sportIds, tx);
      return row;
    });
  }

  /** Replaces the inventory. Each changed condition or inspection date is kept as an inspection record. */
  async setFacilities(user: AuthUser, id: string, items: FacilityInput[]) {
    await this.policy.assertInstitution(user, 'facilities.manage', id);
    const codes = new Set(items.map((x) => x.facilityTypeCode));
    if (codes.size !== items.length)
      throw new ValidationError('List each facility type once', [
        { path: 'items', message: 'Duplicate facility type' },
      ]);
    const known = new Set(
      (await this.db.select({ c: s.facilityTypes.code }).from(s.facilityTypes)).map((r) => r.c),
    );
    const unknown = [...codes].filter((c) => !known.has(c));
    if (unknown.length) throw new ValidationError(`Unknown facility type: ${unknown.join(', ')}`);
    await this.db.transaction(async (tx) => {
      const before = new Map(
        (await tx.select().from(s.facilities).where(eq(s.facilities.institutionId, id))).map((f) => [
          f.facilityTypeCode,
          f,
        ]),
      );
      for (const item of items) {
        const prev = before.get(item.facilityTypeCode);
        const values = {
          count: item.count,
          condition: item.condition,
          lastInspectedOn: item.lastInspectedOn ?? null,
          notes: item.notes ?? null,
          updatedAt: new Date(),
        };
        const [row] = prev
          ? await tx.update(s.facilities).set(values).where(eq(s.facilities.id, prev.id)).returning()
          : await tx
              .insert(s.facilities)
              .values({ institutionId: id, facilityTypeCode: item.facilityTypeCode, ...values })
              .returning();
        const inspected =
          item.lastInspectedOn &&
          (item.lastInspectedOn !== prev?.lastInspectedOn || item.condition !== prev?.condition);
        if (inspected)
          await tx.insert(s.facilityInspections).values({
            facilityId: row!.id,
            inspectedOn: item.lastInspectedOn!,
            condition: item.condition,
            inspectorUserId: user.userId,
            notes: item.notes ?? null,
          });
        before.delete(item.facilityTypeCode);
      }
      for (const gone of before.values()) await tx.delete(s.facilities).where(eq(s.facilities.id, gone.id));
    });
    return this.get(user, id);
  }
}
