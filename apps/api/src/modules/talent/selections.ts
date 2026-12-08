import { and, eq, gt, inArray, sql, type SQL } from 'drizzle-orm';
import {
  addDays,
  decimalAge,
  isoDate,
  istToday,
  makeup,
  maskedCodes,
  relativeAgeQuarter,
  type PanelMemberInput,
  type SelectionDecision,
  type SelectionDecisionInput,
  type SelectionInput,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { asDate, istDate, rowsOf } from './sql';
import { translate } from '@khel/i18n';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { resolveOwner } from '../alerts/routing';
import type { ConfigService } from '../config/service';
import type { NotificationService } from '../notifications/service';

const MANAGE = 'selection.manage';

export interface CandidateSnapshot {
  age: number;
  sex: string;
  districtId: string | null;
  districtName: string | null;
  signal: number | null;
  lower: number | null;
  upper: number | null;
  components: Record<string, number | null>;
  flags: string[];
  relativeAgeQuarter: number;
  maturityCategory: string | null;
  trainingAgeYears: number | null;
  tests: Record<string, number>;
  bestCompetitionPercentile: number | null;
  nominated: boolean;
}

type Access = { manage: boolean; member: { id: string; expiresAt: Date } | null };

/**
 * Selection events (PRD §10.6 steps 3–5, FR-TAL-04): a pool built from criteria, a panel with time-limited
 * access and a conflict check, masked side-by-side comparison, trial results and decisions with reasons.
 */
export class Selections {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  private assertOpen(event: typeof s.selectionEvents.$inferSelect) {
    if (event.status === 'decided' || event.status === 'closed')
      throw new RuleViolationError('selection_closed', 'Decisions on this selection are final');
  }

  private async bumpRevision(id: string, tx: DbOrTx) {
    await tx
      .update(s.selectionEvents)
      .set({ reviewRevision: sql`${s.selectionEvents.reviewRevision} + 1`, updatedAt: new Date() })
      .where(eq(s.selectionEvents.id, id));
  }

  /** Explicit state-authority reconciliation of legacy records, with an audit in the same transaction. */
  async reconcileScope(
    user: AuthUser,
    id: string,
    input: { scopeLevel: 'state' | 'division'; scopeId: string | null; reason: string },
    tx: DbOrTx,
  ) {
    const rule = await this.policy.require(user, MANAGE, tx);
    if (user.scopeLevel !== 'state' || rule !== 'state') throw new NotFoundError('Selection');
    const [event] = await tx
      .select()
      .from(s.selectionEvents)
      .where(eq(s.selectionEvents.id, id))
      .for('update');
    if (!event) throw new NotFoundError('Selection');
    if (event.scopeLevel)
      throw new RuleViolationError('scope_already_set', 'Selection scope is already established');
    if (input.scopeLevel === 'division') {
      const [division] = await tx
        .select({ id: s.divisions.id })
        .from(s.divisions)
        .where(eq(s.divisions.id, input.scopeId!));
      if (!division) throw new NotFoundError('Division');
    }
    await tx
      .update(s.selectionEvents)
      .set({
        scopeLevel: input.scopeLevel,
        scopeId: input.scopeId,
        reviewRevision: sql`${s.selectionEvents.reviewRevision} + 1`,
      })
      .where(eq(s.selectionEvents.id, id));
    await this.audit.append(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        action: 'selection.scope_reconciled',
        objectType: 'selection',
        objectId: id,
        details: input,
        isDemo: user.demo,
      },
      tx,
    );
    return { id };
  }

  /** What the user may do on a selection: manage it (in scope), or review it as an unexpired panel member. */
  async access(
    user: AuthUser,
    id: string,
    ex: DbOrTx = this.db,
    now = new Date(),
  ): Promise<Access & { sel: typeof s.selectionEvents.$inferSelect }> {
    const query = ex.select().from(s.selectionEvents).where(eq(s.selectionEvents.id, id));
    const [sel] = await (ex === this.db ? query : query.for('update'));
    if (!sel) throw new NotFoundError('Selection');
    const [managed] = await ex
      .select({ id: s.selectionEvents.id })
      .from(s.selectionEvents)
      .where(and(eq(s.selectionEvents.id, id), await this.policy.selectionManagerFilter(user, ex)));
    const manage = !!managed;
    const [member] = await ex
      .select({ id: s.panelMembers.id, expiresAt: s.panelMembers.expiresAt })
      .from(s.panelMembers)
      .where(
        and(
          eq(s.panelMembers.selectionId, id),
          eq(s.panelMembers.userId, user.userId),
          gt(s.panelMembers.expiresAt, now),
        ),
      );
    const panelAllowed =
      !!member &&
      !!(await this.policy.ruleFor(user.role, 'selection.panel', ex)) &&
      !(await this.conflict(ex, id, user.userId));
    if (!sel.scopeLevel || (!manage && !panelAllowed)) throw new NotFoundError('Selection');
    return { sel, manage, member: member ?? null };
  }

  async list(user: AuthUser, now = new Date()) {
    const manage = await this.policy.selectionManagerFilter(
      user,
      this.db,
      sql`se.scope_level`,
      sql`se.scope_id`,
    );
    const canPanel = !!(await this.policy.ruleFor(user.role, 'selection.panel'));
    const mine = sql`exists (select 1 from panel_members p where p.selection_id = se.id and p.user_id = ${user.userId} and p.expires_at > ${now})`;
    const rows = await rowsOf<{
      id: string;
      name: string;
      nameHi: string | null;
      sportName: string;
      sportNameHi: string;
      ageMin: number;
      ageMax: number;
      sex: string | null;
      intake: number;
      status: string;
      closesOn: string | null;
      candidates: number;
      decided: number;
      panelExpiresAt: Date | null;
    }>(
      this.db,
      sql`select se.id, se.name, se.name_hi "nameHi", sp.name "sportName", sp.name_hi "sportNameHi", se.age_min "ageMin",
            se.age_max "ageMax", se.sex, se.intake, se.status, se.closes_on::text "closesOn",
            (select count(*)::int from selection_candidates c where c.selection_id = se.id) candidates,
            (select count(*)::int from selection_candidates c where c.selection_id = se.id and c.decision is not null) decided,
            (select max(p.expires_at) from panel_members p where p.selection_id = se.id and p.user_id = ${user.userId}) "panelExpiresAt"
          from selection_events se join sports sp on sp.id = se.sport_id
          where se.scope_level is not null and (${manage} or (${canPanel} and ${mine}))
          order by se.created_at desc`,
    );
    const visible = [];
    for (const row of rows) {
      try {
        await this.access(user, row.id, this.db, now);
        visible.push(row);
      } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
    return visible.map((r) => ({ ...r, panelExpiresAt: asDate(r.panelExpiresAt) }));
  }

  async create(user: AuthUser, input: SelectionInput, tx: DbOrTx) {
    await this.policy.require(user, MANAGE, tx);
    if (user.scopeLevel !== 'state' && user.scopeLevel !== 'division')
      throw new RuleViolationError('selection_scope', 'Selections require a state or division scope');
    if (user.scopeLevel === 'division' && !user.scopeId)
      throw new RuleViolationError('selection_scope', 'A division is required');
    const [scopeGrant] = await rowsOf<{ allowed: boolean }>(
      tx,
      sql`select ${await this.policy.selectionManagerFilter(
        user,
        tx,
        sql`${user.scopeLevel}::text`,
        sql`${user.scopeId}::uuid`,
      )} as allowed`,
    );
    if (!scopeGrant?.allowed) throw new NotFoundError('Selection');
    const [row] = await tx
      .insert(s.selectionEvents)
      .values({
        name: input.name,
        scopeLevel: user.scopeLevel,
        scopeId: user.scopeLevel === 'state' ? null : user.scopeId,
        nameHi: input.nameHi ?? null,
        sportId: input.sportId,
        ageMin: input.ageMin,
        ageMax: input.ageMax,
        sex: input.sex ?? null,
        intake: input.intake,
        closesOn: input.closesOn ?? null,
        criteria: input.criteria,
        createdBy: user.userId,
        isDemo: user.demo,
      })
      .returning({ id: s.selectionEvents.id, status: s.selectionEvents.status });
    return row!;
  }

  /** Builds (or rebuilds, before any decision) the candidate pool from the criteria, in the manager's scope. */
  async buildPool(user: AuthUser, id: string, tx: DbOrTx) {
    const { sel, manage } = await this.access(user, id, tx);
    if (!manage) throw new NotFoundError('Selection');
    this.assertOpen(sel);
    const [decided] = await tx
      .select({ id: s.selectionCandidates.id })
      .from(s.selectionCandidates)
      .where(
        and(eq(s.selectionCandidates.selectionId, id), sql`${s.selectionCandidates.decision} is not null`),
      )
      .limit(1);
    if (decided)
      throw new RuleViolationError(
        'pool_locked',
        'Decisions have been recorded; the pool can no longer change',
      );
    const asOf = sel.closesOn ?? istToday();
    const c = sel.criteria as { minSignal?: number; districtIds?: string[]; watchlistOnly?: boolean };
    const scope = await this.policy.athleteFilter(user, MANAGE, tx);
    const parts: SQL[] = [
      sql`a.status = 'active'`,
      sql`a.deleted_at is null`,
      sql`a.primary_sport_id = ${sel.sportId}`,
      sql`a.date_of_birth <= ${isoDate(addDays(asOf, -Math.round(sel.ageMin * 365.2425)))}`,
      sql`a.date_of_birth > ${isoDate(addDays(asOf, -Math.round((sel.ageMax + 1) * 365.2425)))}`,
      sql`a.id in (select ${s.athletes.id} from ${s.athletes} where ${scope})`,
    ];
    if (sel.sex) parts.push(sql`a.sex = ${sel.sex}`);
    if (c.districtIds?.length)
      parts.push(
        sql`i.district_id in (${sql.join(
          c.districtIds.map((d) => sql`${d}`),
          sql`, `,
        )})`,
      );
    if (c.minSignal !== undefined) parts.push(sql`t.signal >= ${c.minSignal}`);
    const nominated = sql`exists (select 1 from nominations n where n.athlete_id = a.id)`;
    const invited = sql`(select w.action from watchlist_actions w where w.athlete_id = a.id order by w.created_at desc limit 1) = 'invite'`;
    if (c.watchlistOnly) parts.push(sql`(t.on_watchlist or ${nominated} or ${invited})`);
    const pool = await rowsOf<{
      athleteId: string;
      dob: string;
      sex: string;
      cutoff: string | null;
      districtId: string | null;
      districtName: string | null;
      signal: number | null;
      lower: number | null;
      upper: number | null;
      components: Record<string, number | null> | null;
      flags: string[] | null;
      maturityCategory: string | null;
      trainingAgeYears: number | null;
      nominated: boolean;
      invited: boolean;
      tests: Record<string, number> | null;
      bestCompetition: number | null;
    }>(
      tx,
      sql`select a.id "athleteId", a.date_of_birth::text dob, a.sex, sp.age_cutoff cutoff, i.district_id "districtId",
            d.name "districtName", t.signal, t.lower, t.upper, t.components, t.flags,
            coalesce(t.maturity_category, (select m.category from maturity_estimates m where m.athlete_id = a.id order by m.measured_on desc limit 1)) "maturityCategory",
            t.training_age_years "trainingAgeYears", ${nominated} nominated, coalesce(${invited}, false) invited,
            (select jsonb_object_agg(x.test_code, x.p) from (select distinct on (ds.test_code) ds.test_code,
              round(coalesce(ds.maturity_adjusted_percentile, ds.percentile)::numeric, 1)::float p
              from derived_scores ds join results r on r.id = ds.result_id
              where ds.athlete_id = a.id and r.status = 'valid' and not r.superseded
              order by ds.test_code, r.measured_on desc) x) tests,
            (select max((cr.normalised->>'percentile')::float) from competition_results cr where cr.athlete_id = a.id
              and cr.superseded = 0 and cr.verification = 'verified') "bestCompetition"
          from athletes a
          join sports sp on sp.id = a.primary_sport_id
          left join institutions i on i.id = a.primary_institution_id
          left join districts d on d.id = i.district_id
          left join talent_signals t on t.athlete_id = a.id and t.is_latest
          where ${sql.join(parts, sql` and `)}`,
    );
    await tx.delete(s.selectionCandidates).where(eq(s.selectionCandidates.selectionId, id));
    const codes = maskedCodes(
      pool.map((p) => p.athleteId),
      id,
    );
    const rows = pool.map((p) => {
      const snapshot: CandidateSnapshot = {
        age: Math.floor(decimalAge(p.dob, asOf) * 10) / 10,
        sex: p.sex,
        districtId: p.districtId,
        districtName: p.districtName,
        signal: p.signal,
        lower: p.lower,
        upper: p.upper,
        components: p.components ?? {},
        flags: p.flags ?? [],
        relativeAgeQuarter: relativeAgeQuarter(p.dob, p.cutoff ?? '01-01'),
        maturityCategory: p.maturityCategory,
        trainingAgeYears: p.trainingAgeYears,
        tests: p.tests ?? {},
        bestCompetitionPercentile: p.bestCompetition,
        nominated: p.nominated,
      };
      return {
        selectionId: id,
        athleteId: p.athleteId,
        maskedCode: codes.get(p.athleteId)!,
        source: p.invited
          ? ('trial' as const)
          : p.nominated
            ? ('nomination' as const)
            : ('criteria' as const),
        snapshot: snapshot as unknown as Record<string, unknown>,
      };
    });
    for (let i = 0; i < rows.length; i += 300)
      await tx.insert(s.selectionCandidates).values(rows.slice(i, i + 300));
    await tx
      .update(s.selectionEvents)
      .set({
        status: 'pool_built',
        reviewRevision: sql`${s.selectionEvents.reviewRevision} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(s.selectionEvents.id, id));
    return { candidates: rows.length };
  }

  /** The selection with its candidates; names only when a manager asks to unmask (an audited view). */
  async get(user: AuthUser, id: string, unmask = false, now = new Date()) {
    const { sel, manage, member } = await this.access(user, id, this.db, now);
    const reveal = unmask && manage;
    const [sport] = await this.db
      .select({ name: s.sports.name, nameHi: s.sports.nameHi })
      .from(s.sports)
      .where(eq(s.sports.id, sel.sportId));
    const candidates = await rowsOf<{
      id: string;
      maskedCode: string;
      athleteId: string;
      nameEn: string;
      nameHi: string | null;
      humanId: string;
      source: string;
      snapshot: CandidateSnapshot;
      trialScores: Record<string, number>;
      decision: SelectionDecision | null;
      decisionReason: string | null;
      decidedAt: Date | null;
      notifiedAt: Date | null;
    }>(
      this.db,
      sql`select c.id, c.masked_code "maskedCode", c.athlete_id "athleteId", a.name_en "nameEn", a.name_hi "nameHi",
            a.human_id "humanId", c.source, c.snapshot, c.trial_scores "trialScores", c.decision,
            c.decision_reason "decisionReason", c.decided_at "decidedAt", c.notified_at "notifiedAt"
          from selection_candidates c join athletes a on a.id = c.athlete_id
          where c.selection_id = ${id} order by (c.snapshot->>'signal')::float desc nulls last, c.masked_code`,
    );
    if (reveal)
      await this.audit.append({
        actorUserId: user.userId,
        actorRole: user.role,
        action: 'selection.unmask',
        objectType: 'selection',
        objectId: id,
        details: { candidates: candidates.length },
      });
    const panel = manage
      ? await rowsOf<{ id: string; userId: string; name: string; expiresAt: Date; active: boolean }>(
          this.db,
          sql`select p.id, p.user_id "userId", u.display_name name, p.expires_at "expiresAt", p.expires_at > ${now} active
              from panel_members p join users u on u.id = p.user_id where p.selection_id = ${id} order by p.created_at`,
        )
      : [];
    return {
      id: sel.id,
      name: sel.name,
      nameHi: sel.nameHi,
      sportId: sel.sportId,
      sportName: sport?.name ?? '',
      sportNameHi: sport?.nameHi ?? '',
      ageMin: sel.ageMin,
      ageMax: sel.ageMax,
      sex: sel.sex,
      intake: sel.intake,
      status: sel.status,
      closesOn: sel.closesOn,
      criteria: sel.criteria,
      canManage: manage,
      masked: !reveal,
      compareLimits: await this.config.get<{ min: number; max: number }>('selection.compare'),
      panelExpiresAt: member ? asDate(member.expiresAt) : null,
      panel: panel.map((p) => ({ ...p, expiresAt: asDate(p.expiresAt) })),
      candidates: candidates.map(({ athleteId, nameEn, nameHi, humanId, ...c }) => ({
        ...c,
        decidedAt: asDate(c.decidedAt),
        notifiedAt: asDate(c.notifiedAt),
        athleteId: reveal ? athleteId : null,
        name: reveal ? nameEn : null,
        nameHi: reveal ? nameHi : null,
        humanId: reveal ? humanId : null,
      })),
    };
  }

  /** Side-by-side comparison of 2–6 candidates (`selection.compare`), always masked. */
  async compare(user: AuthUser, id: string, candidateIds: string[]) {
    await this.access(user, id);
    const { min, max } = await this.config.get<{ min: number; max: number }>('selection.compare');
    const ids = [...new Set(candidateIds)];
    if (ids.length < min || ids.length > max)
      throw new RuleViolationError('compare_count', `Compare between ${min} and ${max} candidates`, [
        { path: 'ids', message: `${min} to ${max}` },
      ]);
    const rows = await this.db
      .select({
        id: s.selectionCandidates.id,
        maskedCode: s.selectionCandidates.maskedCode,
        snapshot: s.selectionCandidates.snapshot,
        trialScores: s.selectionCandidates.trialScores,
        decision: s.selectionCandidates.decision,
      })
      .from(s.selectionCandidates)
      .where(and(eq(s.selectionCandidates.selectionId, id), inArray(s.selectionCandidates.id, ids)));
    if (rows.length !== ids.length) throw new NotFoundError('Candidate');
    return rows
      .map((r) => ({ ...r, snapshot: r.snapshot as unknown as CandidateSnapshot }))
      .sort((a, b) => a.maskedCode.localeCompare(b.maskedCode));
  }

  async addPanelMember(user: AuthUser, id: string, input: PanelMemberInput, tx: DbOrTx, now = new Date()) {
    const { sel, manage } = await this.access(user, id, tx, now);
    if (!manage) throw new NotFoundError('Selection');
    const [u] = await tx
      .select({ id: s.users.id, active: s.users.isActive })
      .from(s.users)
      .where(eq(s.users.id, input.userId));
    if (!u?.active) throw new NotFoundError('User');
    const conflict = await this.conflict(tx, id, input.userId);
    if (conflict)
      throw new RuleViolationError(
        'panel_conflict',
        conflict === 'staff'
          ? 'Hostel and college staff cannot sit on selection panels'
          : 'This person coaches a candidate in the pool',
      );
    const days = await this.config.getNumber('talent.panel_access_days', tx);
    const longest = addDays(now, days);
    const asked = input.expiresOn ? new Date(`${input.expiresOn}T23:59:59+05:30`) : longest;
    if (asked <= now) throw new RuleViolationError('expiry_past', 'Access must end after today');
    const expiresAt = asked > longest ? longest : asked;
    const [row] = await tx
      .insert(s.panelMembers)
      .values({ selectionId: id, userId: input.userId, expiresAt })
      .returning({ id: s.panelMembers.id, expiresAt: s.panelMembers.expiresAt });
    if (sel.status === 'pool_built')
      await tx
        .update(s.selectionEvents)
        .set({ status: 'reviewing', updatedAt: now })
        .where(eq(s.selectionEvents.id, id));
    await this.notifications.notify(
      input.userId,
      'selection_panel',
      (l) => ({ name: l === 'hi' && sel.nameHi ? sel.nameHi : sel.name, deadline: istDate(expiresAt) }),
      { link: `/talent/selections/${id}`, data: { selectionId: id } },
      tx,
      now,
    );
    return row!;
  }

  /** People who can be added to the panel (active panel-member positions), with any conflict marked. */
  async eligiblePanel(user: AuthUser, id: string, now = new Date()) {
    const { manage } = await this.access(user, id, this.db, now);
    if (!manage) throw new NotFoundError('Selection');
    const people = await rowsOf<{ userId: string; name: string; title: string; onPanel: boolean }>(
      this.db,
      sql`select distinct on (u.id) u.id "userId", u.display_name name, p.title,
            exists (select 1 from panel_members m where m.selection_id = ${id} and m.user_id = u.id and m.expires_at > ${now}) "onPanel"
          from positions p join users u on u.id = p.holder_user_id
          where p.role = 'panel_member' and p.is_active and u.is_active and (p.expires_at is null or p.expires_at > ${now})
          order by u.id, p.title`,
    );
    const out = [];
    for (const p of people) out.push({ ...p, conflict: await this.conflict(this.db, id, p.userId) });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Ends a member's access at once. */
  async removePanelMember(user: AuthUser, id: string, memberId: string, tx: DbOrTx, now = new Date()) {
    const { manage } = await this.access(user, id, tx, now);
    if (!manage) throw new NotFoundError('Selection');
    const [row] = await tx
      .update(s.panelMembers)
      .set({ expiresAt: now, updatedAt: now })
      .where(and(eq(s.panelMembers.id, memberId), eq(s.panelMembers.selectionId, id)))
      .returning({ id: s.panelMembers.id });
    if (!row) throw new NotFoundError('Panel member');
  }

  /**
   * The panel check (2023 Sports Policy): no staff of the configured institution types (hostels and sports
   * colleges), and no coach of a candidate.
   */
  private async conflict(ex: DbOrTx, selectionId: string, userId: string): Promise<'staff' | 'coach' | null> {
    const types = await this.config.get<string[]>('selection.excluded_staff_institution_types', ex);
    const typeList = types.length
      ? sql.join(
          types.map((t) => sql`${t}`),
          sql`, `,
        )
      : sql`null`;
    const [staff] = await rowsOf<{ n: number }>(
      ex,
      sql`select count(*)::int n from (
            select 1 from positions p join institutions i on i.id = p.scope_id
              where p.holder_user_id = ${userId} and p.is_active and p.scope_level = 'institution' and i.type in (${typeList})
            union all
            select 1 from coaches c join squad_coaches sc on sc.coach_id = c.id and sc.deleted_at is null
              join squads q on q.id = sc.squad_id join institutions i on i.id = q.institution_id
              where c.user_id = ${userId} and c.deleted_at is null and i.type in (${typeList})
                and (sc.valid_to is null or sc.valid_to >= current_date)) x`,
    );
    if ((staff?.n ?? 0) > 0) return 'staff';
    const [coach] = await rowsOf<{ n: number }>(
      ex,
      sql`select count(*)::int n from selection_candidates sc2
            join enrolments e on e.athlete_id = sc2.athlete_id and e.status = 'active' and e.deleted_at is null
            join squad_coaches q on q.squad_id = e.squad_id and q.deleted_at is null
            join coaches c on c.id = q.coach_id
          where sc2.selection_id = ${selectionId} and c.user_id = ${userId}`,
    );
    return (coach?.n ?? 0) > 0 ? 'coach' : null;
  }

  async setTrialScores(
    user: AuthUser,
    id: string,
    candidateId: string,
    scores: Record<string, number>,
    tx: DbOrTx,
  ) {
    const { sel } = await this.access(user, id, tx);
    this.assertOpen(sel);
    const [row] = await tx
      .update(s.selectionCandidates)
      .set({ trialScores: scores, updatedAt: new Date() })
      .where(and(eq(s.selectionCandidates.id, candidateId), eq(s.selectionCandidates.selectionId, id)))
      .returning({ id: s.selectionCandidates.id, trialScores: s.selectionCandidates.trialScores });
    if (!row) throw new NotFoundError('Candidate');
    await this.bumpRevision(id, tx);
    return row;
  }

  /** A decision with its reason, by a manager or an unexpired panel member; audited. */
  async decide(
    user: AuthUser,
    id: string,
    candidateId: string,
    input: SelectionDecisionInput,
    tx: DbOrTx,
    now = new Date(),
  ) {
    const { sel } = await this.access(user, id, tx, now);
    if (sel.status === 'decided' || sel.status === 'closed')
      throw new RuleViolationError('selection_closed', 'Decisions on this selection are final');
    const [row] = await tx
      .update(s.selectionCandidates)
      .set({
        decision: input.decision,
        decisionReason: input.reason,
        decidedBy: user.userId,
        decidedAt: now,
        updatedAt: now,
      })
      .where(and(eq(s.selectionCandidates.id, candidateId), eq(s.selectionCandidates.selectionId, id)))
      .returning({
        id: s.selectionCandidates.id,
        decision: s.selectionCandidates.decision,
        maskedCode: s.selectionCandidates.maskedCode,
      });
    if (!row) throw new NotFoundError('Candidate');
    await this.bumpRevision(id, tx);
    return row;
  }

  /** Confirms the decisions once every candidate has one, and tells each candidate's coach and family. */
  async finalize(user: AuthUser, id: string, tx: DbOrTx, now = new Date()) {
    const { sel, manage } = await this.access(user, id, tx, now);
    if (!manage) throw new NotFoundError('Selection');
    if (sel.status === 'decided') return { status: 'decided' as const, notified: 0 };
    this.assertOpen(sel);
    const all = await tx
      .select()
      .from(s.selectionCandidates)
      .where(eq(s.selectionCandidates.selectionId, id));
    if (!all.length) throw new RuleViolationError('empty_pool', 'Build the candidate pool first');
    const undecided = all.filter((c) => !c.decision).length;
    if (undecided)
      throw new RuleViolationError('undecided_candidates', `${undecided} candidate(s) still need a decision`);
    const ladder = await this.config.get<string[]>('alerts.escalation_ladder', tx);
    let notified = 0;
    for (const c of all) {
      const [a] = await rowsOf<{
        userId: string | null;
        institutionId: string | null;
        districtId: string | null;
        nameEn: string;
        nameHi: string | null;
      }>(
        tx,
        sql`select a.user_id "userId", a.primary_institution_id "institutionId", i.district_id "districtId", a.name_en "nameEn", a.name_hi "nameHi"
            from athletes a left join institutions i on i.id = a.primary_institution_id where a.id = ${c.athleteId}`,
      );
      const recipients = new Set<string>();
      if (a?.userId) recipients.add(a.userId);
      for (const g of await rowsOf<{ userId: string }>(
        tx,
        sql`select g.user_id "userId" from guardians g where g.athlete_id = ${c.athleteId} and g.user_id is not null`,
      ))
        recipients.add(g.userId);
      const coach = a
        ? await resolveOwner(
            tx,
            'coach',
            { athleteId: c.athleteId, institutionId: a.institutionId, districtId: a.districtId },
            ladder.slice(0, 1),
          )
        : null;
      if (coach) recipients.add(coach.userId);
      for (const r of recipients)
        await this.notifications.notify(
          r,
          'selection_decision',
          (l) => ({
            name: l === 'hi' && sel.nameHi ? sel.nameHi : sel.name,
            subject: l === 'hi' && a?.nameHi ? a.nameHi : (a?.nameEn ?? ''),
            decision: translate(l, `talent.decision.${c.decision}`),
          }),
          { institutionId: a?.institutionId, link: `/talent/selections/${id}`, data: { selectionId: id } },
          tx,
          now,
        );
      notified += recipients.size;
    }
    await tx
      .update(s.selectionCandidates)
      .set({ notifiedAt: now })
      .where(eq(s.selectionCandidates.selectionId, id));
    await tx
      .update(s.selectionEvents)
      .set({
        status: 'decided',
        reviewRevision: sql`${s.selectionEvents.reviewRevision} + 1`,
        updatedAt: now,
      })
      .where(eq(s.selectionEvents.id, id));
    return { status: 'decided' as const, notified };
  }

  /**
   * Make-up of the shortlist against the pool (FR-TAL-05): the decided shortlist (selected and waitlisted), or
   * before any decision the top `intake` candidates by signal, so skew is visible before confirming.
   */
  async makeup(user: AuthUser, id: string) {
    const { sel } = await this.access(user, id);
    const rows = await this.db
      .select({ snapshot: s.selectionCandidates.snapshot, decision: s.selectionCandidates.decision })
      .from(s.selectionCandidates)
      .where(eq(s.selectionCandidates.selectionId, id));
    const item = (r: (typeof rows)[number]) => {
      const sn = r.snapshot as unknown as CandidateSnapshot;
      return {
        sex: sn.sex,
        districtId: sn.districtName ?? sn.districtId,
        relativeAgeQuarter: sn.relativeAgeQuarter,
        maturityCategory: sn.maturityCategory,
      };
    };
    const decided = rows.filter((r) => r.decision === 'selected' || r.decision === 'waitlist');
    const basis = decided.length ? ('decisions' as const) : ('top_signal' as const);
    const shortlist = decided.length
      ? decided
      : [...rows]
          .sort(
            (a, b) =>
              ((b.snapshot as unknown as CandidateSnapshot).signal ?? -1) -
              ((a.snapshot as unknown as CandidateSnapshot).signal ?? -1),
          )
          .slice(0, sel.intake);
    return {
      basis,
      pool: rows.length,
      shortlist: shortlist.length,
      makeup: makeup(rows.map(item), shortlist.map(item)),
    };
  }

  /** Data for one candidate's evidence pack (masked unless a manager unmasks). */
  async candidate(user: AuthUser, id: string, candidateId: string, unmask = false) {
    const sel = await this.get(user, id, unmask);
    const c = sel.candidates.find((x) => x.id === candidateId);
    if (!c) throw new NotFoundError('Candidate');
    return { selection: sel, candidate: c };
  }
}
