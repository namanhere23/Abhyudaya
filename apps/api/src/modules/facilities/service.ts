import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  facilityIndex,
  istToday,
  periodOf,
  periodSeries,
  type ConditionScores,
  type FacilityCondition,
  type FacilityRequirement,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { DashboardSettings } from '../dashboards/service';
import { rowsOf } from '../talent/sql';

export interface InspectionInput {
  inspectedOn: string;
  condition: FacilityCondition;
  notes?: string | null;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/**
 * Facility monitoring (P17-T04): inventory and Facility Index for every institution in scope, inspections
 * due, condition mix, how the index has moved, and open equipment requests from coaches.
 */
export class FacilityMonitor {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  async overview(user: AuthUser, q: { districtId?: string; institutionId?: string }, now = new Date()) {
    const scope = await this.policy.institutionFilter(user, 'dashboards.view');
    const today = istToday(now);
    const [{ intervalDays }, scores, dash] = await Promise.all([
      this.config.get<{ intervalDays: number }>('facilities.inspection'),
      this.config.get<ConditionScores>('registry.facility_condition_scores'),
      this.config.get<DashboardSettings>('dashboards.settings'),
    ]);
    const insts = await this.db
      .select({
        id: s.institutions.id,
        name: s.institutions.name,
        nameHi: s.institutions.nameHi,
        districtId: s.institutions.districtId,
        districtName: s.districts.name,
      })
      .from(s.institutions)
      .innerJoin(s.districts, eq(s.districts.id, s.institutions.districtId))
      .where(
        and(
          scope,
          eq(s.institutions.active, true),
          q.districtId ? eq(s.institutions.districtId, q.districtId) : undefined,
          q.institutionId ? eq(s.institutions.id, q.institutionId) : undefined,
        ),
      )
      .orderBy(s.institutions.name);
    const ids = insts.map((i) => i.id);
    if (!ids.length)
      return {
        intervalDays,
        summary: { institutions: 0, meanIndex: null, items: 0, poor: 0, inspectionsDue: 0, openRequests: 0 },
        conditionMix: {},
        trend: [],
        institutions: [],
      };
    const [links, inventory, reqs, inspections, requests] = await Promise.all([
      this.db
        .select({
          institutionId: s.institutionSports.institutionId,
          sportId: s.sports.id,
          code: s.sports.code,
        })
        .from(s.institutionSports)
        .innerJoin(s.sports, eq(s.sports.id, s.institutionSports.sportId))
        .where(inArray(s.institutionSports.institutionId, ids)),
      this.db.select().from(s.facilities).where(inArray(s.facilities.institutionId, ids)),
      this.db.select().from(s.facilityRequirements),
      rowsOf<{ facilityId: string; inspectedOn: string; condition: FacilityCondition }>(
        this.db,
        sql`select fi.facility_id "facilityId", fi.inspected_on::text "inspectedOn", fi.condition
          from facility_inspections fi join facilities f on f.id = fi.facility_id
          where f.institution_id in (${sql.join(
            ids.map((x) => sql`${x}::uuid`),
            sql`, `,
          )}) order by fi.inspected_on, fi.created_at`,
      ),
      rowsOf<{ institutionId: string; n: number }>(
        this.db,
        sql`select c.primary_institution_id "institutionId", count(*)::int n from coach_requests r
          join coaches c on c.id = r.coach_id
          where r.type = 'equipment' and r.status = 'submitted' and c.primary_institution_id in (${sql.join(
            ids.map((x) => sql`${x}::uuid`),
            sql`, `,
          )})
          group by c.primary_institution_id`,
      ),
    ]);
    const reqBySport = new Map<string, FacilityRequirement[]>();
    for (const r of reqs) reqBySport.set(r.sportId, [...(reqBySport.get(r.sportId) ?? []), r]);
    const dueBefore = new Date(Date.parse(`${today}T00:00:00Z`) - intervalDays * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const isDue = (f: { lastInspectedOn: string | null }) =>
      !f.lastInspectedOn || f.lastInspectedOn < dueBefore;
    const requestsBy = new Map(requests.map((r) => [r.institutionId, r.n]));
    /** Index of an institution with each item's condition as it stood on a day (from inspections). */
    const indexOn = (instId: string, on: string | null) => {
      const items = inventory
        .filter((f) => f.institutionId === instId)
        .map((f) => {
          if (!on) return f;
          const past = inspections.filter((x) => x.facilityId === f.id && x.inspectedOn <= on).at(-1);
          return past ? { ...f, condition: past.condition } : f;
        });
      const sports = links
        .filter((l) => l.institutionId === instId)
        .map((l) => ({
          sportCode: l.code,
          ...facilityIndex(items, reqBySport.get(l.sportId) ?? [], scores),
        }));
      return { sports, index: mean(sports.map((x) => x.index).filter((v): v is number => v !== null)) };
    };
    const conditionMix: Record<string, number> = {};
    const rows = insts.map((i) => {
      const items = inventory.filter((f) => f.institutionId === i.id);
      for (const f of items) conditionMix[f.condition] = (conditionMix[f.condition] ?? 0) + f.count;
      const { sports, index } = indexOn(i.id, null);
      return {
        ...i,
        index,
        sports: sports.map((x) => ({ sportCode: x.sportCode, index: x.index, missing: x.missing })),
        items: items.map((f) => ({
          id: f.id,
          facilityTypeCode: f.facilityTypeCode,
          count: f.count,
          condition: f.condition,
          lastInspectedOn: f.lastInspectedOn,
          inspectionDue: isDue(f),
        })),
        poor: items.filter((f) => f.condition === 'poor' || f.condition === 'unavailable').length,
        inspectionsDue: items.filter(isDue).length,
        openRequests: requestsBy.get(i.id) ?? 0,
      };
    });
    const trend = periodSeries(periodOf('month', today), Math.max(2, dash.trendPeriods)).map((p) => {
      const on = p.to > today ? today : p.to;
      return {
        period: p.key,
        meanIndex: mean(insts.map((i) => indexOn(i.id, on).index).filter((v): v is number => v !== null)),
      };
    });
    return {
      intervalDays,
      summary: {
        institutions: rows.length,
        meanIndex: mean(rows.map((r) => r.index).filter((v): v is number => v !== null)),
        items: inventory.length,
        poor: rows.reduce((a, r) => a + r.poor, 0),
        inspectionsDue: rows.reduce((a, r) => a + r.inspectionsDue, 0),
        openRequests: rows.reduce((a, r) => a + r.openRequests, 0),
      },
      conditionMix,
      trend,
      institutions: rows,
    };
  }

  /** Inspection history of one facility item. */
  async history(user: AuthUser, facilityId: string) {
    const f = await this.facility(facilityId);
    await this.policy.assertInstitution(user, 'dashboards.view', f.institutionId);
    const rows = await this.db
      .select()
      .from(s.facilityInspections)
      .where(eq(s.facilityInspections.facilityId, facilityId))
      .orderBy(desc(s.facilityInspections.inspectedOn), desc(s.facilityInspections.createdAt));
    return rows.map((r) => ({
      id: r.id,
      inspectedOn: r.inspectedOn,
      condition: r.condition,
      notes: r.notes,
      inspectorUserId: r.inspectorUserId,
    }));
  }

  private async facility(id: string) {
    const [f] = await this.db.select().from(s.facilities).where(eq(s.facilities.id, id));
    if (!f) throw new NotFoundError('Facility');
    return f;
  }

  /** Records an inspection; the item takes its condition when it is the latest one. */
  async inspect(user: AuthUser, facilityId: string, input: InspectionInput, now = new Date()) {
    const f = await this.facility(facilityId);
    await this.policy.assertInstitution(user, 'facilities.manage', f.institutionId);
    if (input.inspectedOn > istToday(now))
      throw new RuleViolationError('future_inspection', 'An inspection cannot be dated in the future', [
        { path: 'inspectedOn', message: 'Must be today or earlier' },
      ]);
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(s.facilityInspections)
        .values({
          facilityId,
          inspectedOn: input.inspectedOn,
          condition: input.condition,
          inspectorUserId: user.userId,
          notes: input.notes ?? null,
        })
        .returning();
      const latest = !f.lastInspectedOn || input.inspectedOn >= f.lastInspectedOn;
      if (latest)
        await tx
          .update(s.facilities)
          .set({ condition: input.condition, lastInspectedOn: input.inspectedOn, updatedAt: new Date() })
          .where(eq(s.facilities.id, facilityId));
      return { id: row!.id, facilityId, current: latest };
    });
  }
}
