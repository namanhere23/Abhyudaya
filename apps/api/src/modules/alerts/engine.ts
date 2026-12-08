import { and, asc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import {
  addDays,
  isoDate,
  istToday,
  OPEN_CASE_STATES,
  type AlertRulePatch,
  type CaseState,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { translate, type Lang } from '@khel/i18n';
import { NotFoundError, PreconditionFailedError, RuleViolationError } from '../../lib/errors';
import type { ConfigService } from '../config/service';
import type { NotificationService } from '../notifications/service';
import { candidatesFor, type Candidate, type RuleParams } from './candidates';
import { resolveOwner } from './routing';

export type AlertRule = typeof s.alertRules.$inferSelect;
export const STATUS_CHANGED_TOPIC = 'analytics.status_changed';
export const DATA_CORRECTED_TOPIC = 'analytics.data_corrected';

const fmt = (d: Date) => istToday(d).split('-').reverse().join('-');
const open = inArray(s.cases.state, [...OPEN_CASE_STATES] as CaseState[]);

/** Names shown in a notification for a subject, in both languages. */
async function subjectName(ex: DbOrTx, c: Candidate): Promise<{ en: string; hi: string }> {
  if (c.athleteId) {
    const [a] = await ex
      .select({ en: s.athletes.nameEn, hi: s.athletes.nameHi })
      .from(s.athletes)
      .where(eq(s.athletes.id, c.athleteId));
    if (a) return { en: a.en, hi: a.hi ?? a.en };
  }
  if (c.institutionId) {
    const [i] = await ex
      .select({ en: s.institutions.name, hi: s.institutions.nameHi })
      .from(s.institutions)
      .where(eq(s.institutions.id, c.institutionId));
    if (i) return { en: i.en, hi: i.hi ?? i.en };
  }
  return { en: '', hi: '' };
}

export interface EvaluateSummary {
  asOf: string;
  types: Record<string, { candidates: number; opened: number; suppressed: number }>;
}

/**
 * The alert engine (PRD §10.5): runs the enabled rules, opens one case per subject and type, attaches
 * repeats to the open case as suppressed alerts, routes the case to its owner and notifies them.
 */
export class AlertEngine {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
  ) {}

  async rules(ex: DbOrTx = this.db): Promise<AlertRule[]> {
    return ex.select().from(s.alertRules).orderBy(asc(s.alertRules.type));
  }

  async rule(type: string, ex: DbOrTx = this.db): Promise<AlertRule> {
    const [r] = await ex.select().from(s.alertRules).where(eq(s.alertRules.type, type));
    if (!r) throw new NotFoundError('Alert rule');
    return r;
  }

  /** Changes a rule's thresholds or routing; the version goes up (FR-ALR-08). */
  async updateRule(type: string, patch: AlertRulePatch, tx: DbOrTx) {
    const rule = await this.rule(type, tx);
    if (rule.version !== patch.version) throw new PreconditionFailedError();
    if (patch.ownerRole) {
      const ladder = await this.config.get<string[]>('alerts.escalation_ladder', tx);
      if (!ladder.includes(patch.ownerRole))
        throw new RuleViolationError('unknown_role', 'The owner must be a role on the escalation ladder', [
          { path: 'ownerRole', message: 'Not on the ladder' },
        ]);
    }
    const { version, ...changes } = patch;
    const [saved] = await tx
      .update(s.alertRules)
      .set({
        ...changes,
        params: patch.params ? { ...rule.params, ...patch.params } : rule.params,
        version: version + 1,
        updatedAt: new Date(),
      })
      .where(and(eq(s.alertRules.type, type), eq(s.alertRules.version, version)))
      .returning({ id: s.alertRules.id, type: s.alertRules.type, version: s.alertRules.version });
    if (!saved) throw new PreconditionFailedError();
    return saved;
  }

  /** Raises one alert. Returns the case it opened, or null when it was attached to an open case. */
  async raise(tx: DbOrTx, rule: AlertRule, c: Candidate, now = new Date()): Promise<string | null> {
    const reason = (lang: Lang) =>
      translate(lang, `alerts.reason.${c.hit.reason}`, {
        ...c.hit.params,
        ...(lang === 'hi' ? c.paramsHi : {}),
      });
    const alert = {
      type: rule.type,
      ruleVersion: rule.version,
      subjectType: c.subjectType,
      subjectId: c.subjectId,
      athleteId: c.athleteId,
      institutionId: c.institutionId,
      districtId: c.districtId,
      severity: rule.severity,
      reasonEn: reason('en'),
      reasonHi: reason('hi'),
      evidence: { ...c.hit.evidence, reason: c.hit.reason, params: c.hit.params },
    };
    const [existing] = await tx
      .select({ id: s.cases.id })
      .from(s.cases)
      .where(
        and(
          eq(s.cases.subjectType, c.subjectType),
          eq(s.cases.subjectId, c.subjectId),
          eq(s.cases.type, rule.type),
          open,
        ),
      );
    if (existing) {
      await tx.insert(s.alerts).values({ ...alert, suppressed: true, caseId: existing.id });
      return null;
    }
    const [a] = await tx.insert(s.alerts).values(alert).returning({ id: s.alerts.id });
    const ladder = await this.config.get<string[]>('alerts.escalation_ladder', tx);
    const owner = await resolveOwner(tx, rule.ownerRole, c, ladder);
    const deadlineAt = addDays(now, rule.deadlineDays);
    const [created] = await tx
      .insert(s.cases)
      .values({
        alertId: a!.id,
        type: rule.type,
        subjectType: c.subjectType,
        subjectId: c.subjectId,
        athleteId: c.athleteId,
        institutionId: c.institutionId,
        districtId: c.districtId,
        severity: rule.severity,
        ownerUserId: owner?.userId ?? null,
        ownerPositionId: owner?.positionId ?? null,
        ownerRole: owner?.role ?? rule.ownerRole,
        escalationLevel: Math.max(
          0,
          ladder.indexOf(owner?.role ?? rule.ownerRole) - Math.max(0, ladder.indexOf(rule.ownerRole)),
        ),
        deadlineAt,
      })
      .onConflictDoNothing()
      .returning({ id: s.cases.id });
    if (!created) {
      // Another writer opened the case a moment ago: this alert becomes a repeat of it.
      await tx.update(s.alerts).set({ suppressed: true }).where(eq(s.alerts.id, a!.id));
      return null;
    }
    await tx.update(s.alerts).set({ caseId: created.id }).where(eq(s.alerts.id, a!.id));
    await tx.insert(s.caseEvents).values({
      caseId: created.id,
      kind: 'opened',
      toState: 'new',
      data: { ownerRole: owner?.role ?? null },
    });
    if (owner) {
      const name = await subjectName(tx, c);
      await this.notifications.notify(
        owner.userId,
        'case_opened',
        (lang) => ({
          type: lang === 'hi' ? rule.nameHi : rule.nameEn,
          subject: lang === 'hi' ? name.hi : name.en,
          reason: reason(lang),
          deadline: fmt(deadlineAt),
        }),
        { link: `/alerts/${created.id}`, institutionId: c.institutionId, data: { caseId: created.id } },
        tx,
        now,
      );
    }
    return created.id;
  }

  /** Runs every enabled rule (or the given types) as of today and raises what fires. */
  async evaluate(
    opts: { types?: string[]; asOf?: string; athleteIds?: string[]; now?: Date } = {},
  ): Promise<EvaluateSummary> {
    const now = opts.now ?? new Date();
    const asOf = opts.asOf ?? istToday(now);
    const summary: EvaluateSummary = { asOf, types: {} };
    for (const rule of await this.rules()) {
      if (!rule.enabled || (opts.types && !opts.types.includes(rule.type))) continue;
      const found = await candidatesFor(
        this.db,
        this.config,
        rule.type,
        rule.params as RuleParams,
        asOf,
        opts.athleteIds,
      );
      let opened = 0;
      for (const c of found) if (await this.db.transaction((tx) => this.raise(tx, rule, c, now))) opened++;
      summary.types[rule.type] = { candidates: found.length, opened, suppressed: found.length - opened };
    }
    return summary;
  }

  /**
   * Consumes the analytics outbox: a status that changed to stalled or declining raises its alert at once;
   * a correction closes the progress cases it no longer supports (outcome `data_corrected`, FR-ALR-08).
   */
  async processOutbox(
    now = new Date(),
    limit = 500,
  ): Promise<{ processed: number; opened: number; closed: number }> {
    const o = s.outbox;
    const pending = await this.db
      .select({ id: o.id, topic: o.topic, payload: o.payload })
      .from(o)
      .where(
        and(
          inArray(o.topic, [STATUS_CHANGED_TOPIC, DATA_CORRECTED_TOPIC]),
          isNull(o.processedAt),
          lte(o.availableAt, now),
        ),
      )
      .orderBy(asc(o.availableAt))
      .limit(limit);
    if (!pending.length) return { processed: 0, opened: 0, closed: 0 };
    const worse = [
      ...new Set(
        pending
          .filter(
            (p) =>
              p.topic === STATUS_CHANGED_TOPIC &&
              (p.payload.to === 'stalled' || p.payload.to === 'declining'),
          )
          .map((p) => String(p.payload.athleteId)),
      ),
    ];
    const corrected = [
      ...new Set(
        pending.filter((p) => p.topic !== STATUS_CHANGED_TOPIC).map((p) => String(p.payload.athleteId)),
      ),
    ];
    let opened = 0;
    if (worse.length) {
      const summary = await this.evaluate({ types: ['stalled', 'declining'], athleteIds: worse, now });
      opened = Object.values(summary.types).reduce((n, t) => n + t.opened, 0);
    }
    const closed = corrected.length ? await this.closeCorrected(corrected, now) : 0;
    await this.db
      .update(o)
      .set({ processedAt: now })
      .where(
        inArray(
          o.id,
          pending.map((p) => p.id),
        ),
      );
    return { processed: pending.length, opened, closed };
  }

  /** Closes open stalled/declining cases whose athlete's latest status no longer matches. */
  private async closeCorrected(athleteIds: string[], now: Date): Promise<number> {
    const c = s.cases;
    const rows = await this.db
      .select({ id: c.id, type: c.type, state: c.state, athleteId: c.athleteId })
      .from(c)
      .where(and(inArray(c.athleteId, athleteIds), inArray(c.type, ['stalled', 'declining']), open));
    let closed = 0;
    for (const r of rows) {
      const [latest] = await this.db
        .select({ status: s.progressStatus.status })
        .from(s.progressStatus)
        .where(and(eq(s.progressStatus.athleteId, r.athleteId!), eq(s.progressStatus.isLatest, true)));
      if (latest?.status === r.type) continue;
      await this.db.transaction(async (tx) => {
        await tx
          .update(c)
          .set({
            state: 'resolved',
            outcomeCode: 'data_corrected',
            closedAt: now,
            version: sql`${c.version} + 1`,
            updatedAt: now,
          })
          .where(eq(c.id, r.id));
        await tx.insert(s.caseEvents).values({
          caseId: r.id,
          kind: 'auto_closed',
          fromState: r.state,
          toState: 'resolved',
          data: { outcomeCode: 'data_corrected', status: latest?.status ?? null },
        });
      });
      closed++;
    }
    return closed;
  }

  /**
   * Threshold-change simulation (FR-ALR-08): replays the rule over the last quarter with the current and
   * proposed parameters. A subject counts as a new alert when it fires at a step but not at the one before,
   * as one open case would.
   */
  async simulate(type: string, proposed: RuleParams, now = new Date()) {
    const rule = await this.rule(type);
    const { days, stepDays } = await this.config.get<{ days: number; stepDays: number }>('alerts.simulation');
    const to = istToday(now);
    const dates: string[] = [];
    for (let d = days; d >= 0; d -= stepDays) dates.push(isoDate(addDays(to, -d)));
    const run = async (params: RuleParams) => {
      let prev = new Set<string>();
      const subjects = new Set<string>();
      let alerts = 0;
      const points: number[] = [];
      for (const asOf of dates) {
        const ids = new Set(
          (await candidatesFor(this.db, this.config, type, params, asOf)).map(
            (c) => `${c.subjectType}:${c.subjectId}`,
          ),
        );
        const fresh = [...ids].filter((id) => !prev.has(id));
        alerts += fresh.length;
        fresh.forEach((id) => subjects.add(id));
        points.push(fresh.length);
        prev = ids;
      }
      return { alerts, subjects: subjects.size, points };
    };
    const current = await run(rule.params as RuleParams);
    const next = await run({ ...(rule.params as RuleParams), ...proposed });
    return {
      type,
      from: dates[0]!,
      to,
      current: { alerts: current.alerts, subjects: current.subjects },
      proposed: { alerts: next.alerts, subjects: next.subjects },
      points: dates.map((asOf, i) => ({ asOf, current: current.points[i]!, proposed: next.points[i]! })),
    };
  }

  /** Usefulness and precision per alert type (FR-ALR-08 admin view). */
  async precision() {
    const c = s.cases;
    const rows = await this.db
      .select({
        type: c.type,
        open: sql<number>`count(*) filter (where ${open})::int`,
        closed: sql<number>`count(*) filter (where not ${open})::int`,
        useful: sql<number>`count(*) filter (where ${c.usefulness} = 'useful')::int`,
        notUseful: sql<number>`count(*) filter (where ${c.usefulness} = 'not_useful')::int`,
      })
      .from(c)
      .groupBy(c.type);
    return rows.map((r) => ({
      ...r,
      precision: r.useful + r.notUseful ? r.useful / (r.useful + r.notUseful) : null,
    }));
  }
}
