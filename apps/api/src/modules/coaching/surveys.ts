import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  feedbackAggregate,
  istToday,
  monthsBetween,
  type FeedbackResponseInput,
  type SurveyOpenInput,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { ConflictError, ForbiddenError, NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import { rowsOf } from '../talent/sql';
import { coachAccess } from './reviews';

export interface FeedbackSettings {
  minResponses: number;
  minAge: number;
  /** [code, English text, Hindi text] */
  items: [string, string, string][];
}

/**
 * The termly anonymous athlete feedback survey (FR-COA-08). Answers are stored without any athlete id;
 * who has answered is kept apart, only to stop a second answer. A response gets a random id and the
 * survey's opening date as its timestamp, so it cannot be matched to a participation row by time.
 * Results are shown only as aggregates of at least `minResponses` answers.
 */
export class FeedbackSurveys {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  settings(ex?: DbOrTx) {
    return this.config.get<FeedbackSettings>('coaching.feedback', ex);
  }

  /** Opens the survey for a term, for the given coaches or every active coach in scope. */
  async open(user: AuthUser, input: SurveyOpenInput) {
    const scope = await this.policy.coachFilter(user, 'coach_dev.manage');
    const coaches = await this.db
      .select({ id: s.coaches.id })
      .from(s.coaches)
      .where(
        and(
          scope,
          eq(s.coaches.active, true),
          sql`${s.coaches.deletedAt} is null`,
          input.coachIds ? inArray(s.coaches.id, input.coachIds) : undefined,
        ),
      );
    if (input.coachIds && coaches.length !== new Set(input.coachIds).size) throw new NotFoundError('Coach');
    if (!coaches.length) return { opened: 0, skipped: 0 };
    const created = await this.db
      .insert(s.feedbackSurveys)
      .values(
        coaches.map((c) => ({
          coachId: c.id,
          term: input.term,
          opensOn: input.opensOn,
          closesOn: input.closesOn,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: s.feedbackSurveys.id });
    return { opened: created.length, skipped: coaches.length - created.length };
  }

  /** A coach's surveys with their aggregates; nothing per item below the minimum number of answers. */
  async results(user: AuthUser, coachId: string) {
    await coachAccess(this.db, this.policy, user, 'coach_dev.view', coachId);
    const settings = await this.settings();
    const surveys = await this.db
      .select()
      .from(s.feedbackSurveys)
      .where(eq(s.feedbackSurveys.coachId, coachId))
      .orderBy(desc(s.feedbackSurveys.opensOn));
    const responses = surveys.length
      ? await this.db
          .select({ surveyId: s.feedbackResponses.surveyId, scores: s.feedbackResponses.scores })
          .from(s.feedbackResponses)
          .where(
            inArray(
              s.feedbackResponses.surveyId,
              surveys.map((x) => x.id),
            ),
          )
      : [];
    const codes = settings.items.map((i) => i[0]);
    return {
      minResponses: settings.minResponses,
      items: settings.items.map(([code, en, hi]) => ({ code, textEn: en, textHi: hi })),
      surveys: surveys.map((x) => ({
        id: x.id,
        term: x.term,
        opensOn: x.opensOn,
        closesOn: x.closesOn,
        ...feedbackAggregate(
          responses.filter((r) => r.surveyId === x.id).map((r) => r.scores),
          codes,
          settings.minResponses,
        ),
      })),
    };
  }

  private athleteOf(user: AuthUser): string {
    if (user.scopeLevel !== 'self' || !user.scopeId) throw new ForbiddenError();
    return user.scopeId;
  }

  /** Open surveys of the athlete's current coaches the athlete has not answered, if old enough. */
  private async openFor(ex: DbOrTx, athleteId: string, today: string, minAge: number) {
    const [athlete] = await rowsOf<{ dob: string }>(
      ex,
      sql`select date_of_birth::text dob from athletes where id = ${athleteId}`,
    );
    if (!athlete || monthsBetween(athlete.dob, today) / 12 < minAge) return [];
    return rowsOf<{
      id: string;
      term: string;
      closesOn: string;
      coachId: string;
      coachNameEn: string;
      coachNameHi: string | null;
    }>(
      ex,
      sql`select distinct f.id, f.term, f.closes_on::text "closesOn", c.id "coachId", c.name_en "coachNameEn",
          c.name_hi "coachNameHi"
        from feedback_surveys f
        join coaches c on c.id = f.coach_id
        join squad_coaches sc on sc.coach_id = c.id and sc.deleted_at is null
          and sc.valid_from <= ${today}::date and (sc.valid_to is null or sc.valid_to >= ${today}::date)
        join enrolments e on e.squad_id = sc.squad_id and e.athlete_id = ${athleteId}
          and e.status = 'active' and e.deleted_at is null
        where f.opens_on <= ${today}::date and f.closes_on >= ${today}::date
          and not exists (select 1 from feedback_participation p where p.survey_id = f.id and p.athlete_id = ${athleteId})
        order by "closesOn"`,
    );
  }

  /** Surveys waiting for the signed-in athlete, with the fixed items in both languages. */
  async mine(user: AuthUser, now = new Date()) {
    const athleteId = this.athleteOf(user);
    const settings = await this.settings();
    const surveys = await this.openFor(this.db, athleteId, istToday(now), settings.minAge);
    return {
      items: settings.items.map(([code, en, hi]) => ({ code, textEn: en, textHi: hi })),
      surveys,
    };
  }

  async respond(user: AuthUser, surveyId: string, input: FeedbackResponseInput, now = new Date()) {
    const athleteId = this.athleteOf(user);
    return this.db.transaction(async (tx) => {
      const settings = await this.settings(tx);
      const open = await this.openFor(tx, athleteId, istToday(now), settings.minAge);
      const survey = open.find((x) => x.id === surveyId);
      if (!survey) {
        const [answered] = await tx
          .select({ id: s.feedbackParticipation.id })
          .from(s.feedbackParticipation)
          .where(
            and(
              eq(s.feedbackParticipation.surveyId, surveyId),
              eq(s.feedbackParticipation.athleteId, athleteId),
            ),
          );
        if (answered) throw new ConflictError('You have already answered this survey');
        throw new NotFoundError('Survey');
      }
      const codes = settings.items.map((i) => i[0]).sort();
      const given = Object.keys(input.scores).sort();
      if (given.length !== codes.length || given.some((c, i) => c !== codes[i]))
        throw new RuleViolationError('answer_every_item', 'Answer each question once', [
          { path: 'scores', message: `Expected ${codes.join(', ')}` },
        ]);
      const [f] = await tx
        .select({ opensOn: s.feedbackSurveys.opensOn })
        .from(s.feedbackSurveys)
        .where(eq(s.feedbackSurveys.id, surveyId));
      const stamp = new Date(`${f!.opensOn}T00:00:00Z`);
      await tx.insert(s.feedbackParticipation).values({ surveyId, athleteId });
      await tx.insert(s.feedbackResponses).values({
        id: randomUUID(),
        surveyId,
        scores: input.scores,
        createdAt: stamp,
        updatedAt: stamp,
      });
      return { surveyId, recorded: true };
    });
  }
}
