import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  adjustForMethod,
  ageCategoryAt,
  evaluate,
  istToday,
  periodKey,
  personalRecords,
  type Criteria,
  type Direction,
  type MeasurementMethod,
  type Repeatable,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import type { ConfigService } from '../config/service';
import type { NotificationService } from '../notifications/service';
import { rowsOf } from '../talent/sql';
import {
  athleteFacts,
  coachFacts,
  coachRosters,
  type AthleteSnapshot,
  type BenchmarkLevels,
  type CoachSnapshot,
  type EngineSettings,
} from './facts';

type Subject = 'athlete' | 'coach';
type XpConfig = Record<Subject, Record<string, number>>;

interface XpRow {
  subjectType: Subject;
  subjectId: string;
  source: string;
  sourceId: string;
  xp: number;
  earnedOn: string;
}

export interface GamificationRun {
  asOf: string;
  athletes: number;
  coaches: number;
  personalRecords: { added: number; removed: number };
  records: number;
  awards: number;
  xpRows: number;
  notified: number;
}

const CHUNK = 1000;
async function insertChunked<T>(
  ex: DbOrTx,
  rows: T[],
  write: (ex: DbOrTx, chunk: T[]) => Promise<unknown[]>,
): Promise<number> {
  let n = 0;
  for (let i = 0; i < rows.length; i += CHUNK) n += (await write(ex, rows.slice(i, i + CHUNK))).length;
  return n;
}

/**
 * The daily gamification run (P16): personal records, platform records, facts, streaks, badges and XP.
 * Every step is idempotent: re-running on the same day writes nothing new. Rules, XP values, levels and
 * thresholds are read from the database, so behaviour changes by editing data only.
 */
export class GamificationRunner {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
  ) {}

  async settings(ex?: DbOrTx) {
    const [engine, xp, seasonStart, policy, profile, handTiming] = await Promise.all([
      this.config.get<EngineSettings>('gamification.engine', ex),
      this.config.get<XpConfig>('gamification.xp', ex),
      this.config.get<string>('gamification.season_start', ex),
      this.config.get<BenchmarkLevels & { ageCategories: number[] }>('benchmarks.policy', ex),
      this.config.get<{ coverageDays: number }>('coaching.profile', ex),
      this.config.get<Record<string, number>>('assessment.hand_timing_adjustment_s', ex),
    ]);
    return { engine, xp, seasonStart, policy, coverageDays: profile.coverageDays, handTiming };
  }

  /** The scheduler's entry: notifies only once a first (back-filling) run has happened. */
  async tick(now = new Date()) {
    const [prior] = await this.db.select({ id: s.xpLedger.id }).from(s.xpLedger).limit(1);
    return this.run(now, { notify: !!prior });
  }

  async run(now = new Date(), opts: { notify?: boolean } = {}): Promise<GamificationRun> {
    const today = istToday(now);
    const cfg = await this.settings();
    const pr = await this.personalRecords(today, cfg.handTiming);
    const records = await this.platformRecords(today, cfg.engine, cfg.policy.ageCategories, cfg.handTiming);
    const athletes = await rowsOf<{ id: string }>(
      this.db,
      sql`select id from athletes where deleted_at is null and status = 'active' order by id`,
    );
    const coaches = await rowsOf<{ id: string }>(
      this.db,
      sql`select id from coaches where deleted_at is null and active order by id`,
    );
    const aFacts = await athleteFacts(
      this.db,
      athletes.map((a) => a.id),
      today,
      cfg.engine,
      cfg.policy,
    );
    const rosters = await coachRosters(this.db, today);
    const cFacts = await coachFacts(
      this.db,
      coaches.map((c) => c.id),
      today,
      now,
      cfg.engine,
      cfg.coverageDays,
      rosters,
      aFacts,
    );
    await this.streaks(aFacts, cFacts);
    const awarded = await this.award(aFacts, cFacts, today, cfg.seasonStart, now);
    const xpRows = await this.xp(today, cfg.xp, rosters);
    const notified = opts.notify ? await this.notify(awarded, now) : 0;
    return {
      asOf: today,
      athletes: athletes.length,
      coaches: coaches.length,
      personalRecords: pr,
      records,
      awards: awarded.length,
      xpRows,
      notified,
    };
  }

  /** Valid results that count (exceptional ones only once verified), adjusted for hand timing. */
  private async countedResults(today: string, handTiming: Record<string, number>) {
    const rows = await rowsOf<{
      id: string;
      athleteId: string;
      testCode: string;
      value: number;
      adjusted: number | null;
      method: MeasurementMethod;
      on: string;
      direction: Direction;
      decimals: number;
      sex: string;
      dob: string;
      institutionId: string | null;
      districtId: string | null;
      name: string;
    }>(
      this.db,
      sql`select r.id, r.athlete_id "athleteId", r.test_code "testCode", r.value, d.adjusted_value adjusted,
          r.method, r.measured_on::text "on", tv.direction, tv.decimals, a.sex, a.date_of_birth::text dob,
          a.primary_institution_id "institutionId", i.district_id "districtId", a.name_en name
        from results r
        join test_versions tv on tv.id = r.test_version_id
        join athletes a on a.id = r.athlete_id and a.deleted_at is null
        left join institutions i on i.id = a.primary_institution_id
        left join derived_scores d on d.result_id = r.id
        where r.status = 'valid' and not r.superseded and r.deleted_at is null and r.value is not null
          and (not r.exceptional or r.verification = 'verified') and not tv.is_growth
          and r.measured_on <= ${today}::date`,
    );
    return rows.map((r) => ({
      ...r,
      value: r.adjusted ?? adjustForMethod(r.value, r.method, r.testCode, handTiming, r.decimals),
    }));
  }

  /** Personal records per athlete and test (P16-T02); a record whose result stopped counting is removed. */
  private async personalRecords(today: string, handTiming: Record<string, number>) {
    const results = await this.countedResults(today, handTiming);
    const series = new Map<string, typeof results>();
    for (const r of results) {
      const k = `${r.athleteId}|${r.testCode}`;
      series.set(k, [...(series.get(k) ?? []), r]);
    }
    const wanted: (typeof s.personalRecords.$inferInsert)[] = [];
    for (const rs of series.values()) {
      const events = personalRecords(
        rs.map((r) => ({ id: r.id, value: r.value, on: r.on })),
        rs[0]!.direction,
      );
      events.forEach((e, i) =>
        wanted.push({
          athleteId: rs[0]!.athleteId,
          testCode: rs[0]!.testCode,
          value: e.value,
          previousValue: e.previous,
          resultId: e.resultId,
          setOn: e.setOn,
          isCurrent: i === events.length - 1,
        }),
      );
    }
    return this.db.transaction(async (tx) => {
      const existing = await tx
        .select({
          id: s.personalRecords.id,
          resultId: s.personalRecords.resultId,
          isCurrent: s.personalRecords.isCurrent,
        })
        .from(s.personalRecords)
        .where(isNull(s.personalRecords.deletedAt));
      const want = new Map(wanted.map((w) => [w.resultId!, w]));
      const stale = existing.filter((e) => !e.resultId || !want.has(e.resultId)).map((e) => e.id);
      if (stale.length)
        await tx
          .update(s.personalRecords)
          .set({ deletedAt: new Date(), isCurrent: false })
          .where(inArray(s.personalRecords.id, stale));
      const have = new Set(existing.map((e) => e.resultId));
      const added = await insertChunked(
        tx,
        wanted.filter((w) => !have.has(w.resultId!)),
        (ex, chunk) =>
          ex
            .insert(s.personalRecords)
            .values(chunk)
            .onConflictDoNothing()
            .returning({ id: s.personalRecords.id }),
      );
      const flip = existing.filter(
        (e) => e.resultId && want.has(e.resultId) && want.get(e.resultId)!.isCurrent !== e.isCurrent,
      );
      for (const current of [true, false]) {
        const xs = flip.filter((e) => want.get(e.resultId!)!.isCurrent === current).map((e) => e.id);
        if (xs.length)
          await tx
            .update(s.personalRecords)
            .set({ isCurrent: current })
            .where(inArray(s.personalRecords.id, xs));
      }
      return { added, removed: stale.length };
    });
  }

  /**
   * Platform records: the best counted result per test, age category and sex in each institution, district
   * and the state (P16-T04). They are derived, so they are rebuilt each run; records from other sources
   * (federation, national) are kept as entered.
   */
  private async platformRecords(
    today: string,
    engine: EngineSettings,
    ageCategories: number[],
    handTiming: Record<string, number>,
  ) {
    const results = await this.countedResults(today, handTiming);
    type Best = {
      r: (typeof results)[number];
      scopeId: string | null;
      level: string;
      cat: string;
      n: Set<string>;
    };
    const best = new Map<string, Best>();
    for (const r of results) {
      const age = (Date.parse(r.on) - Date.parse(r.dob)) / (365.25 * 86_400_000);
      const cat = ageCategoryAt(age, ageCategories);
      for (const level of engine.recordScopes) {
        const scopeId =
          level === 'institution' ? r.institutionId : level === 'district' ? r.districtId : null;
        if (level !== 'state' && !scopeId) continue;
        const k = `${level}|${scopeId}|${r.testCode}|${cat}|${r.sex}`;
        const cur = best.get(k);
        const better = !cur || (r.direction === 'lower' ? r.value < cur.r.value : r.value > cur.r.value);
        const n = cur?.n ?? new Set<string>();
        n.add(r.athleteId);
        if (better) best.set(k, { r, scopeId, level, cat, n });
        else cur.n = n;
      }
    }
    const rows = [...best.values()]
      .filter((b) => b.n.size >= engine.recordMinEntrants)
      .map((b) => ({
        scopeLevel: b.level as 'institution' | 'district' | 'state',
        scopeId: b.scopeId,
        testCode: b.r.testCode,
        ageCategory: b.cat,
        sex: b.r.sex as 'F' | 'M',
        value: b.r.value,
        unit: '',
        holderName: b.r.name,
        holderAthleteId: b.r.athleteId,
        setOn: b.r.on,
        source: 'platform',
      }));
    const units = await rowsOf<{ code: string; unit: string }>(
      this.db,
      sql`select distinct on (test_code) test_code code, unit from test_versions order by test_code, version desc`,
    );
    const unitOf = new Map(units.map((u) => [u.code, u.unit]));
    for (const r of rows) r.unit = unitOf.get(r.testCode) ?? '';
    return this.db.transaction(async (tx) => {
      await tx.delete(s.records).where(eq(s.records.source, 'platform'));
      return insertChunked(tx, rows, (ex, chunk) =>
        ex.insert(s.records).values(chunk).returning({ id: s.records.id }),
      );
    });
  }

  private async streaks(aFacts: Map<string, AthleteSnapshot>, cFacts: Map<string, CoachSnapshot>) {
    const rows: (typeof s.streaks.$inferInsert)[] = [];
    for (const [id, a] of aFacts) {
      rows.push({ subjectType: 'athlete', subjectId: id, kind: 'attendance', ...pick(a.attendanceStreak) });
      rows.push({ subjectType: 'athlete', subjectId: id, kind: 'improvement', ...pick(a.improvementStreak) });
    }
    for (const [id, c] of cFacts)
      rows.push({ subjectType: 'coach', subjectId: id, kind: 'logging_weeks', ...pick(c.loggingStreak) });
    await insertChunked(this.db, rows, (ex, chunk) =>
      ex
        .insert(s.streaks)
        .values(chunk)
        .onConflictDoUpdate({
          target: [s.streaks.subjectType, s.streaks.subjectId, s.streaks.kind],
          set: {
            current: sql`excluded.current`,
            best: sql`greatest(${s.streaks.best}, excluded.best)`,
            lastEventOn: sql`excluded.last_event_on`,
            updatedAt: new Date(),
          },
        })
        .returning({ id: s.streaks.id }),
    );
  }

  /** Evaluates every active badge for every subject; new awards only (unique per period key). */
  private async award(
    aFacts: Map<string, AthleteSnapshot>,
    cFacts: Map<string, CoachSnapshot>,
    today: string,
    seasonStart: string,
    now: Date,
  ) {
    const defs = await this.db.select().from(s.badgeDefinitions).where(eq(s.badgeDefinitions.active, true));
    const rows: (typeof s.awards.$inferInsert)[] = [];
    for (const d of defs) {
      const subjects: [string, Record<string, unknown>, string | null][] =
        d.subjectType === 'athlete'
          ? [...aFacts].map(([id, a]) => [id, a.facts, a.cycleEnd])
          : [...cFacts].map(([id, c]) => [id, c.facts, null]);
      for (const [id, facts, cycleEnd] of subjects) {
        if (!evaluate(d.criteria as Criteria, facts as Record<string, number | boolean | null>)) continue;
        const key = periodKey(d.repeatable as Repeatable, today, seasonStart, cycleEnd);
        if (!key) continue;
        rows.push({
          badgeCode: d.code,
          subjectType: d.subjectType,
          subjectId: id,
          periodKey: key,
          context: { facts: snapshotOf(d.criteria as Criteria, facts) },
          awardedAt: now,
        });
      }
    }
    const created: { id: string; badgeCode: string; subjectType: Subject; subjectId: string }[] = [];
    for (let i = 0; i < rows.length; i += CHUNK)
      created.push(
        ...(await this.db
          .insert(s.awards)
          .values(rows.slice(i, i + CHUNK))
          .onConflictDoNothing()
          .returning({
            id: s.awards.id,
            badgeCode: s.awards.badgeCode,
            subjectType: s.awards.subjectType,
            subjectId: s.awards.subjectId,
          })),
      );
    return created;
  }

  /** XP from configured events, one ledger row per event (unique source id), dated when it happened. */
  private async xp(today: string, cfg: XpConfig, rosters: { coachId: string; athleteId: string }[]) {
    const a = cfg.athlete ?? {};
    const c = cfg.coach ?? {};
    const rows: XpRow[] = [];
    const add = (
      subjectType: Subject,
      xp: number | undefined,
      source: string,
      list: { subjectId: string; sourceId: string; on: string }[],
    ) => {
      if (!xp) return;
      for (const x of list)
        rows.push({ subjectType, subjectId: x.subjectId, source, sourceId: x.sourceId, xp, earnedOn: x.on });
    };
    type Ev = { subjectId: string; sourceId: string; on: string };
    const [attended, assessed, prs, goals, medals, logged, onTime, events, awards] = await Promise.all([
      rowsOf<Ev>(
        this.db,
        sql`select a.athlete_id "subjectId", a.id::text "sourceId", ts.session_date::text "on"
        from attendance a join training_sessions ts on ts.id = a.session_id
        where a.status = 'present' and a.deleted_at is null and ts.deleted_at is null and ts.session_date <= ${today}::date`,
      ),
      rowsOf<Ev>(
        this.db,
        sql`select athlete_id "subjectId", coalesce(event_id::text, measured_on::text) "sourceId",
          min(measured_on)::text "on"
        from results where status = 'valid' and not superseded and deleted_at is null and measured_on <= ${today}::date
        group by athlete_id, coalesce(event_id::text, measured_on::text)`,
      ),
      rowsOf<Ev>(
        this.db,
        sql`select athlete_id "subjectId", result_id::text "sourceId", set_on::text "on"
        from personal_records where previous_value is not null and deleted_at is null`,
      ),
      rowsOf<Ev>(
        this.db,
        sql`select athlete_id "subjectId", id::text "sourceId", coalesce(achieved_on, updated_at::date)::text "on"
        from goals where status = 'achieved' and deleted_at is null`,
      ),
      rowsOf<Ev & { medal: string }>(
        this.db,
        sql`select cr.athlete_id "subjectId", cr.id::text "sourceId",
          coalesce(c.end_on, c.start_on)::text "on", cr.medal
        from competition_results cr join competitions c on c.id = cr.competition_id
        where cr.medal is not null and cr.verification = 'verified' and cr.superseded = 0 and cr.deleted_at is null`,
      ),
      rowsOf<Ev>(
        this.db,
        sql`select coach_id "subjectId", id::text "sourceId", session_date::text "on"
        from training_sessions where coach_id is not null and deleted_at is null and session_date <= ${today}::date`,
      ),
      rowsOf<Ev>(
        this.db,
        sql`select c.id "subjectId", k.id::text "sourceId", (k.closed_at at time zone 'Asia/Kolkata')::date::text "on"
        from cases k join coaches c on c.user_id = k.owner_user_id
        where k.closed_at is not null and k.closed_at <= k.deadline_at and k.deleted_at is null`,
      ),
      rowsOf<Ev>(
        this.db,
        sql`select c.id "subjectId", e.id::text "sourceId", e.held_on::text "on"
        from assessment_events e join coaches c on c.user_id = e.administrator_user_id
        where e.held_on is not null and e.held_on <= ${today}::date and e.deleted_at is null`,
      ),
      rowsOf<Ev & { subjectType: Subject; xp: number; category: string }>(
        this.db,
        sql`select w.subject_type "subjectType",
          w.subject_id "subjectId", w.id::text "sourceId", (w.awarded_at at time zone 'Asia/Kolkata')::date::text "on",
          b.xp, b.category
        from awards w join badge_definitions b on b.code = w.badge_code where w.deleted_at is null`,
      ),
    ]);
    add('athlete', a.session_attended, 'session_attended', attended);
    add('athlete', a.assessment_completed, 'assessment_completed', assessed);
    add('athlete', a.personal_record, 'personal_record', prs);
    add('athlete', a.goal_achieved, 'goal_achieved', goals);
    for (const m of ['gold', 'silver', 'bronze'])
      add(
        'athlete',
        a[`medal_${m}`],
        `medal_${m}`,
        medals.filter((x) => x.medal === m),
      );
    add('coach', c.session_logged, 'session_logged', logged);
    add('coach', c.case_on_time, 'case_on_time', onTime);
    add('coach', c.event_submitted, 'event_submitted', events);
    for (const w of awards)
      rows.push({
        subjectType: w.subjectType,
        subjectId: w.subjectId,
        source: 'badge',
        sourceId: w.sourceId,
        xp: w.xp,
        earnedOn: w.on,
      });
    // A coach earns from their current athletes' records and benchmark badges.
    const coachesOf = new Map<string, string[]>();
    for (const r of rosters) coachesOf.set(r.athleteId, [...(coachesOf.get(r.athleteId) ?? []), r.coachId]);
    const viaAthletes = (xp: number | undefined, source: string, list: Ev[]) =>
      add(
        'coach',
        xp,
        source,
        list.flatMap((x) =>
          (coachesOf.get(x.subjectId) ?? []).map((coachId) => ({ ...x, subjectId: coachId })),
        ),
      );
    viaAthletes(c.athlete_pr, 'athlete_pr', prs);
    viaAthletes(
      c.athlete_benchmark,
      'athlete_benchmark',
      awards.filter((w) => w.subjectType === 'athlete' && w.category === 'benchmark'),
    );
    return insertChunked(this.db, rows, (ex, chunk) =>
      ex.insert(s.xpLedger).values(chunk).onConflictDoNothing().returning({ id: s.xpLedger.id }),
    );
  }

  /** Tells athletes (their own account) and coaches about new badges. */
  private async notify(awarded: { badgeCode: string; subjectType: Subject; subjectId: string }[], now: Date) {
    if (!awarded.length) return 0;
    const defs = await this.db.select().from(s.badgeDefinitions);
    const byCode = new Map(defs.map((d) => [d.code, d]));
    const athleteUsers = await this.db
      .select({ athleteId: s.positions.scopeId, userId: s.positions.holderUserId })
      .from(s.positions)
      .where(and(eq(s.positions.role, 'athlete'), eq(s.positions.isActive, true)));
    const coachUsers = await this.db
      .select({ id: s.coaches.id, userId: s.coaches.userId, institutionId: s.coaches.primaryInstitutionId })
      .from(s.coaches);
    const coachInstitutions = new Map(coachUsers.map((c) => [c.id, c.institutionId]));
    const userOf = new Map<string, string>();
    for (const u of athleteUsers) if (u.athleteId && u.userId) userOf.set(`athlete:${u.athleteId}`, u.userId);
    for (const u of coachUsers) if (u.userId) userOf.set(`coach:${u.id}`, u.userId);
    let n = 0;
    for (const w of awarded) {
      const userId = userOf.get(`${w.subjectType}:${w.subjectId}`);
      const d = byCode.get(w.badgeCode);
      if (!userId || !d) continue;
      await this.notifications.notify(
        userId,
        'badge_awarded',
        (lang) => ({ badge: lang === 'hi' ? d.nameHi : d.nameEn }),
        {
          link: '/achievements',
          institutionId: w.subjectType === 'coach' ? coachInstitutions.get(w.subjectId) : null,
          athleteId: w.subjectType === 'athlete' ? w.subjectId : null,
          data: { badge: d.code },
        },
        this.db,
        now,
      );
      n++;
    }
    return n;
  }
}

function pick(x: { current: number; best: number; lastOn: string | null }) {
  return { current: x.current, best: x.best, lastEventOn: x.lastOn };
}

/** The facts a badge read when it was awarded, so the badge can say why it was earned. */
function snapshotOf(c: Criteria, facts: Record<string, unknown>): Record<string, unknown> {
  const keys = new Set<string>();
  const walk = (x: Criteria) => {
    if ('all' in x) x.all.forEach(walk);
    else if ('any' in x) x.any.forEach(walk);
    else if ('not' in x) walk(x.not);
    else keys.add(x.fact);
  };
  walk(c);
  return Object.fromEntries([...keys].map((k) => [k, facts[k] ?? null]));
}
