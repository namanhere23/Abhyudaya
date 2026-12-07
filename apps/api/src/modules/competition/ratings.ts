import { and, asc, desc, eq, isNull, ne } from 'drizzle-orm';
import { istToday, ratePeriods, uuidv7, type BoutInput, type Glicko2Settings } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';

const b = s.bouts;
const INVERSE = { win: 'loss', loss: 'win', draw: 'draw' } as const;

interface RatingSettings extends Glicko2Settings {
  periodMonths: number;
}

/** Period ends (last day of each period) from the first bout's period to the one holding `today`. */
export function periodEnds(first: string, today: string, months: number): string[] {
  const ends: string[] = [];
  const [fy, fm] = first.split('-').map(Number) as [number, number];
  let index = Math.floor((fy * 12 + fm - 1) / months); // period number since year 0
  for (;;) {
    const lastMonth = (index + 1) * months; // months since year 0 of the month after the period
    const end = new Date(Date.UTC(Math.floor(lastMonth / 12), lastMonth % 12, 0)).toISOString().slice(0, 10);
    ends.push(end);
    if (end >= today) return ends;
    index++;
  }
}

/** Bouts and Glicko-2 ratings for head-to-head sports (FR-CMP-06). */
export class BoutsAndRatings {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  /** Records a bout; when the opponent is registered, the same bout is recorded from their side too. */
  async record(user: AuthUser, p: BoutInput, tx: DbOrTx) {
    await this.policy.assertAthlete(user, 'competitions.manage', p.athleteId, tx);
    let sportId: string | null;
    if (p.competitionId) {
      const [comp] = await tx.select().from(s.competitions).where(eq(s.competitions.id, p.competitionId));
      if (!comp) throw new NotFoundError('Competition');
      if (comp.status !== 'approved')
        throw new RuleViolationError(
          'competition_not_approved',
          'Bouts can be entered once the competition is approved',
        );
      sportId = comp.sportId;
    } else {
      const [a] = await tx
        .select({ sportId: s.athletes.primarySportId })
        .from(s.athletes)
        .where(eq(s.athletes.id, p.athleteId));
      sportId = a?.sportId ?? null;
    }
    const [sport] = sportId ? await tx.select().from(s.sports).where(eq(s.sports.id, sportId)) : [];
    if (!sport?.headToHead)
      throw new RuleViolationError('not_head_to_head', 'Bouts are recorded for head-to-head sports only');
    const [existing] = await tx.select().from(b).where(eq(b.id, p.id));
    if (existing) return existing;
    const [row] = await tx
      .insert(b)
      .values({
        id: p.id,
        competitionId: p.competitionId ?? null,
        sportId: sport.id,
        athleteId: p.athleteId,
        opponentAthleteId: p.opponentAthleteId ?? null,
        opponentName: p.opponentAthleteId ? null : (p.opponentName ?? null),
        round: p.round ?? null,
        score: p.score ?? null,
        outcome: p.outcome,
        boutDate: p.boutDate,
      })
      .returning();
    if (p.opponentAthleteId)
      await tx.insert(b).values({
        id: uuidv7(),
        competitionId: p.competitionId ?? null,
        sportId: sport.id,
        athleteId: p.opponentAthleteId,
        opponentAthleteId: p.athleteId,
        round: p.round ?? null,
        score: p.score ? p.score.split('-').reverse().join('-') : null,
        outcome: INVERSE[p.outcome],
        boutDate: p.boutDate,
      });
    return row!;
  }

  /** One athlete's bouts (newest first) and rating history. */
  async forAthlete(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, 'competitions.view', athleteId);
    const opp = s.athletes;
    const bouts = await this.db
      .select({
        id: b.id,
        competitionId: b.competitionId,
        competitionName: s.competitions.name,
        opponentAthleteId: b.opponentAthleteId,
        opponentName: b.opponentName,
        opponentRegisteredName: opp.nameEn,
        round: b.round,
        score: b.score,
        outcome: b.outcome,
        boutDate: b.boutDate,
        verification: b.verification,
      })
      .from(b)
      .leftJoin(s.competitions, eq(s.competitions.id, b.competitionId))
      .leftJoin(opp, eq(opp.id, b.opponentAthleteId))
      .where(and(eq(b.athleteId, athleteId), isNull(b.deletedAt)))
      .orderBy(desc(b.boutDate))
      .limit(50);
    const ratings = await this.db
      .select({
        sportId: s.ratings.sportId,
        rating: s.ratings.rating,
        rd: s.ratings.rd,
        volatility: s.ratings.volatility,
        periodEnd: s.ratings.periodEnd,
        bouts: s.ratings.bouts,
      })
      .from(s.ratings)
      .where(eq(s.ratings.athleteId, athleteId))
      .orderBy(asc(s.ratings.periodEnd));
    return {
      bouts: bouts.map(({ opponentRegisteredName, ...x }) => ({
        ...x,
        opponentName: opponentRegisteredName ?? x.opponentName,
      })),
      ratings,
    };
  }

  /**
   * Rebuilds every head-to-head sport's ratings from its bouts (rejected bouts excluded). Ratings are a
   * pure function of the bouts and the configured settings, so a full rebuild is always consistent.
   */
  async recompute(today = istToday()) {
    const st = await this.config.get<RatingSettings>('ratings.glicko2');
    const sports = await this.db.select().from(s.sports).where(eq(s.sports.headToHead, true));
    let snapshots = 0;
    for (const sport of sports) {
      const rows = await this.db
        .select({
          athleteId: b.athleteId,
          opponentId: b.opponentAthleteId,
          outcome: b.outcome,
          date: b.boutDate,
        })
        .from(b)
        .where(and(eq(b.sportId, sport.id), ne(b.verification, 'rejected'), isNull(b.deletedAt)))
        .orderBy(asc(b.boutDate));
      await this.db.transaction(async (tx) => {
        await tx.delete(s.ratings).where(eq(s.ratings.sportId, sport.id));
        if (!rows.length) return;
        const snaps = ratePeriods(rows, periodEnds(rows[0]!.date, today, st.periodMonths), st);
        for (let i = 0; i < snaps.length; i += 500)
          await tx
            .insert(s.ratings)
            .values(snaps.slice(i, i + 500).map((x) => ({ ...x, sportId: sport.id })));
        snapshots += snaps.length;
      });
    }
    return { sports: sports.length, snapshots };
  }
}
