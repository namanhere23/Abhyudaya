import { and, asc, eq, isNull, lt, sql, type SQL } from 'drizzle-orm';
import {
  addDays,
  decimalAge,
  isoDate,
  istToday,
  meritRanks,
  trialScore,
  type ProspectInput,
  type TrialInput,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { rowsOf } from './sql';
import { activeNorms } from '../../jobs/analytics/settings';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';

const CAP = 'trials.manage';

/**
 * Trials (FR-ASM-09): prospects registered with minimal data and consent, tested on the trial's battery,
 * scored against norms and ranked on a merit list. A prospect who is not linked to an athlete record and
 * has not opted into the talent pool is purged once `trials.prospect_retention_days` have passed.
 */
export class Trials {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  /** Trials in the user's district scope (state sees all). */
  private async scope(user: AuthUser, ex: DbOrTx = this.db): Promise<SQL> {
    const rule = await this.policy.require(user, CAP, ex);
    if (rule === 'state') return sql`true`;
    if (rule === 'dist') return sql`t.district_id = ${user.scopeId}`;
    if (rule === 'div')
      return sql`t.district_id in (select id from districts where division_id = ${user.scopeId})`;
    return sql`t.created_by = ${user.userId}`;
  }

  private async load(user: AuthUser, id: string, ex: DbOrTx) {
    const [t] = await rowsOf<typeof s.trials.$inferSelect>(
      ex,
      sql`select t.id, t.name, t.name_hi "nameHi", t.sport_id "sportId", t.district_id "districtId", t.venue,
            t.held_on::text "heldOn", t.battery_code "batteryCode", t.status
          from trials t where t.id = ${id} and ${await this.scope(user, ex)}`,
    );
    if (!t) throw new NotFoundError('Trial');
    return t;
  }

  async list(user: AuthUser) {
    return rowsOf<{
      id: string;
      name: string;
      nameHi: string | null;
      sportName: string;
      heldOn: string;
      venue: string | null;
      status: string;
      prospects: number;
      districtName: string | null;
    }>(
      this.db,
      sql`select t.id, t.name, t.name_hi "nameHi", sp.name "sportName", t.held_on::text "heldOn", t.venue, t.status,
            d.name "districtName", (select count(*)::int from trial_prospects p where p.trial_id = t.id) prospects
          from trials t join sports sp on sp.id = t.sport_id left join districts d on d.id = t.district_id
          where ${await this.scope(user)} order by t.held_on desc`,
    );
  }

  async create(user: AuthUser, input: TrialInput, tx: DbOrTx) {
    const rule = await this.policy.require(user, CAP, tx);
    const districtId = input.districtId ?? (rule === 'dist' ? user.scopeId : null);
    if (rule === 'dist' && districtId !== user.scopeId)
      throw new RuleViolationError('out_of_scope', 'Hold trials in your own district', [
        { path: 'districtId', message: 'Your district' },
      ]);
    if (input.batteryCode) {
      const [b] = await tx
        .select({ id: s.batteries.id })
        .from(s.batteries)
        .where(eq(s.batteries.code, input.batteryCode));
      if (!b)
        throw new RuleViolationError('unknown_battery', 'Unknown test battery', [
          { path: 'batteryCode', message: 'Choose from the list' },
        ]);
    }
    const [row] = await tx
      .insert(s.trials)
      .values({
        ...input,
        nameHi: input.nameHi ?? null,
        venue: input.venue ?? null,
        batteryCode: input.batteryCode ?? null,
        districtId,
        status: 'open',
        createdBy: user.userId,
      })
      .returning({ id: s.trials.id, status: s.trials.status });
    return row!;
  }

  /** The battery's tests with their direction (lower or higher is better). */
  private async tests(ex: DbOrTx, batteryCode: string | null) {
    if (!batteryCode) return [];
    return rowsOf<{
      testCode: string;
      direction: 'higher' | 'lower';
      nameEn: string;
      nameHi: string;
      unit: string;
    }>(
      ex,
      sql`select bt.test_code "testCode", tv.direction, tv.name_en "nameEn", tv.name_hi "nameHi", tv.unit
          from batteries b join battery_tests bt on bt.battery_id = b.id
          join lateral (select * from test_versions v where v.test_code = bt.test_code and v.valid_from <= current_date
            order by v.valid_from desc, v.version desc limit 1) tv on true
          where b.code = ${batteryCode} order by bt.sort_order`,
    );
  }

  async get(user: AuthUser, id: string) {
    const t = await this.load(user, id, this.db);
    const prospects = await this.db
      .select({
        id: s.trialProspects.id,
        name: s.trialProspects.name,
        nameHi: s.trialProspects.nameHi,
        dateOfBirth: s.trialProspects.dateOfBirth,
        sex: s.trialProspects.sex,
        consentMethod: s.trialProspects.consentMethod,
        talentPoolOptIn: s.trialProspects.talentPoolOptIn,
        results: s.trialProspects.results,
        score: s.trialProspects.score,
        meritRank: s.trialProspects.meritRank,
        purgeAfter: s.trialProspects.purgeAfter,
      })
      .from(s.trialProspects)
      .where(eq(s.trialProspects.trialId, id))
      .orderBy(asc(s.trialProspects.meritRank), asc(s.trialProspects.name));
    return { ...t, tests: await this.tests(this.db, t.batteryCode), prospects };
  }

  async addProspect(user: AuthUser, id: string, input: ProspectInput, tx: DbOrTx) {
    const t = await this.load(user, id, tx);
    if (t.status === 'published')
      throw new RuleViolationError('trial_published', 'The merit list is published');
    const days = await this.config.getNumber('trials.prospect_retention_days', tx);
    const [row] = await tx
      .insert(s.trialProspects)
      .values({
        trialId: id,
        name: input.name,
        nameHi: input.nameHi ?? null,
        dateOfBirth: input.dateOfBirth,
        sex: input.sex,
        guardianPhone: input.guardianPhone ?? null,
        consentMethod: input.consentMethod,
        talentPoolOptIn: input.talentPoolOptIn,
        purgeAfter: isoDate(addDays(t.heldOn, days)),
      })
      .returning({ id: s.trialProspects.id, purgeAfter: s.trialProspects.purgeAfter });
    return row!;
  }

  /** Records a prospect's results (battery tests only) and scores them against norms. */
  async recordResults(
    user: AuthUser,
    id: string,
    prospectId: string,
    results: Record<string, number>,
    tx: DbOrTx,
  ) {
    const t = await this.load(user, id, tx);
    if (t.status === 'published')
      throw new RuleViolationError('trial_published', 'The merit list is published');
    const tests = await this.tests(tx, t.batteryCode);
    const unknown = Object.keys(results).filter((k) => !tests.some((x) => x.testCode === k));
    if (unknown.length)
      throw new RuleViolationError(
        'not_in_battery',
        `Not tests of this trial: ${unknown.join(', ')}`,
        unknown.map((k) => ({ path: `results.${k}`, message: 'Not in the battery' })),
      );
    const [p] = await tx
      .select()
      .from(s.trialProspects)
      .where(and(eq(s.trialProspects.id, prospectId), eq(s.trialProspects.trialId, id)));
    if (!p) throw new NotFoundError('Prospect');
    const merged = { ...p.results, ...results };
    const norms = (await activeNorms(tx))?.rows ?? [];
    const scored = trialScore(merged, tests, p.sex, decimalAge(p.dateOfBirth, t.heldOn), norms);
    const [row] = await tx
      .update(s.trialProspects)
      .set({ results: merged, score: scored.score, updatedAt: new Date() })
      .where(eq(s.trialProspects.id, prospectId))
      .returning({
        id: s.trialProspects.id,
        score: s.trialProspects.score,
        results: s.trialProspects.results,
      });
    return { ...row!, percentiles: scored.percentiles };
  }

  /** Ranks every scored prospect and publishes the merit list. */
  async publish(user: AuthUser, id: string, tx: DbOrTx) {
    await this.load(user, id, tx);
    const ps = await tx
      .select({ id: s.trialProspects.id, score: s.trialProspects.score })
      .from(s.trialProspects)
      .where(eq(s.trialProspects.trialId, id));
    const ranks = meritRanks(ps);
    for (const p of ps)
      await tx
        .update(s.trialProspects)
        .set({ meritRank: ranks.get(p.id) ?? null, updatedAt: new Date() })
        .where(eq(s.trialProspects.id, p.id));
    await tx.update(s.trials).set({ status: 'published', updatedAt: new Date() }).where(eq(s.trials.id, id));
    return { status: 'published' as const, ranked: ranks.size };
  }

  /** Deletes prospects past retention who are neither in the talent pool nor linked to an athlete. */
  async purge(now = new Date()): Promise<number> {
    const today = istToday(now);
    const gone = await this.db.transaction(async (tx) => {
      const rows = await tx
        .delete(s.trialProspects)
        .where(
          and(
            lt(s.trialProspects.purgeAfter, today),
            eq(s.trialProspects.talentPoolOptIn, false),
            isNull(s.trialProspects.athleteId),
          ),
        )
        .returning({ id: s.trialProspects.id, trialId: s.trialProspects.trialId });
      if (rows.length)
        await this.audit.append(
          {
            action: 'trial_prospects.purge',
            objectType: 'trial_prospect',
            details: { count: rows.length, trials: [...new Set(rows.map((r) => r.trialId))] },
          },
          tx,
        );
      return rows.length;
    });
    return gone;
  }
}
