import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import {
  addDays,
  isoDate,
  istToday,
  wellnessRedFlags,
  type InjuryInput,
  type InjuryUpdate,
  type WellnessInput,
  type WellnessRedFlagRule,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { ForbiddenError, NotFoundError, PreconditionFailedError, RuleViolationError } from '../../lib/errors';
import { maskFields } from '../../policy/masking';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { CaptureGate } from '../registry/consent';
import { assertReasonCode } from '../registry/common';

type InjuryRow = typeof s.injuries.$inferSelect;
type WellnessRow = typeof s.wellnessCheckins.$inferSelect;

const notFuture = (date: string, today: string, path: string) => {
  if (date > today)
    throw new RuleViolationError('future_date', 'This date is in the future', [
      { path, message: 'Choose today or an earlier day' },
    ]);
};

/**
 * Injuries (FR-TRN-06): anyone who may see the athlete sees that an injury exists and how it limits training;
 * medical notes are written and read by medical roles only. Open injury periods are excluded from stall
 * detection by the analytics engine.
 */
export class InjuryService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(user: AuthUser, q: { athleteId?: string; squadId?: string; open?: boolean }) {
    const filter = await this.policy.athleteFilter(user, 'athletes.view');
    const rows = await this.db
      .select({
        row: s.injuries,
        nameEn: s.athletes.nameEn,
        nameHi: s.athletes.nameHi,
        humanId: s.athletes.humanId,
      })
      .from(s.injuries)
      .innerJoin(s.athletes, eq(s.athletes.id, s.injuries.athleteId))
      .where(
        and(
          isNull(s.injuries.deletedAt),
          filter,
          q.athleteId ? eq(s.injuries.athleteId, q.athleteId) : undefined,
          q.open === true ? isNull(s.injuries.returnedOn) : undefined,
          q.open === false ? sql`${s.injuries.returnedOn} is not null` : undefined,
          q.squadId
            ? sql`${s.injuries.athleteId} in (select e.athlete_id from enrolments e where e.squad_id = ${q.squadId} and e.status in ('active', 'on_leave') and e.deleted_at is null)`
            : undefined,
        ),
      )
      .orderBy(desc(s.injuries.occurredOn))
      .limit(500);
    return Promise.all(
      rows.map(async (r) => ({
        ...(await this.view(user, r.row)),
        athleteName: r.nameEn,
        athleteNameHi: r.nameHi,
        athleteHumanId: r.humanId,
      })),
    );
  }

  async create(user: AuthUser, input: InjuryInput) {
    await this.policy.assertAthlete(user, 'injuries.record', input.athleteId);
    await this.assertMedicalWrite(user, input.medicalNotes);
    const today = istToday(this.now());
    notFuture(input.occurredOn, today, 'occurredOn');
    if (input.expectedReturnOn && input.expectedReturnOn < input.occurredOn)
      throw new RuleViolationError('return_before_injury', 'Return cannot be before the injury', [
        { path: 'expectedReturnOn', message: 'Choose a date on or after the injury' },
      ]);
    await assertReasonCode(this.db, 'body_area', input.bodyArea, 'bodyArea');
    await assertReasonCode(this.db, 'injury_type', input.type, 'type');
    const [row] = await this.db
      .insert(s.injuries)
      .values({
        ...input,
        expectedReturnOn: input.expectedReturnOn ?? null,
        medicalNotes: input.medicalNotes || null,
        reportedBy: user.userId,
      })
      .returning();
    return this.view(user, row!);
  }

  async update(user: AuthUser, id: string, input: InjuryUpdate) {
    const [current] = await this.db
      .select()
      .from(s.injuries)
      .where(and(eq(s.injuries.id, id), isNull(s.injuries.deletedAt)));
    if (!current) throw new NotFoundError('Injury');
    await this.policy.assertAthlete(user, 'injuries.record', current.athleteId);
    if (input.medicalNotes !== undefined) await this.assertMedicalWrite(user, input.medicalNotes);
    if (current.version !== input.version) throw new PreconditionFailedError();
    if (input.returnedOn) {
      notFuture(input.returnedOn, istToday(this.now()), 'returnedOn');
      if (input.returnedOn < current.occurredOn)
        throw new RuleViolationError('return_before_injury', 'Return cannot be before the injury', [
          { path: 'returnedOn', message: 'Choose a date on or after the injury' },
        ]);
    }
    const { version: _v, ...changes } = input;
    const [row] = await this.db
      .update(s.injuries)
      .set({ ...changes, updatedAt: new Date() })
      .where(eq(s.injuries.id, id))
      .returning();
    return this.view(user, row!);
  }

  /** Writing medical notes needs the same right as reading them. */
  private async assertMedicalWrite(user: AuthUser, notes: string | null | undefined) {
    if (notes && !(await this.policy.ruleFor(user.role, 'medical.view')))
      throw new ForbiddenError('Only medical staff can write medical notes');
  }

  private view(user: AuthUser, r: InjuryRow) {
    return maskFields(this.policy, user, 'injury', {
      id: r.id,
      athleteId: r.athleteId,
      occurredOn: r.occurredOn,
      bodyArea: r.bodyArea,
      type: r.type,
      trainingImpact: r.trainingImpact,
      expectedReturnOn: r.expectedReturnOn,
      returnedOn: r.returnedOn,
      medicalNotes: r.medicalNotes,
      version: r.version,
    });
  }
}

/**
 * Wellness check-ins (FR-TRN-07): five 1–5 items by the athlete (or their coach). A red flag — any item at
 * the floor or a low total, from config — asks the coach to check in, and stays on Today until followed up.
 */
export class WellnessService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly consent: CaptureGate,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async submit(user: AuthUser, input: WellnessInput) {
    await this.policy.assertAthlete(user, 'wellness.submit', input.athleteId);
    notFuture(input.checkinDate, istToday(this.now()), 'checkinDate');
    await this.consent.gate(input.athleteId, 'wellness');
    const rule = await this.config.get<WellnessRedFlagRule>('training.wellness_red_flag');
    const flags = wellnessRedFlags(input, rule);
    const values = {
      sleep: input.sleep,
      fatigue: input.fatigue,
      soreness: input.soreness,
      stress: input.stress,
      mood: input.mood,
      redFlag: flags.length ? 1 : 0,
      note: input.note || null,
      updatedAt: new Date(),
    };
    const [row] = await this.db
      .insert(s.wellnessCheckins)
      .values({ athleteId: input.athleteId, checkinDate: input.checkinDate, ...values })
      .onConflictDoUpdate({
        target: [s.wellnessCheckins.athleteId, s.wellnessCheckins.checkinDate],
        set: values,
      })
      .returning();
    return { ...(await this.view(user, row!)), flags };
  }

  async list(user: AuthUser, athleteId: string, days: number) {
    await this.policy.assertAthlete(user, 'athletes.view', athleteId);
    const from = isoDate(addDays(istToday(this.now()), -days + 1));
    const rows = await this.db
      .select()
      .from(s.wellnessCheckins)
      .where(
        and(
          eq(s.wellnessCheckins.athleteId, athleteId),
          isNull(s.wellnessCheckins.deletedAt),
          gte(s.wellnessCheckins.checkinDate, from),
        ),
      )
      .orderBy(asc(s.wellnessCheckins.checkinDate));
    return Promise.all(rows.map((r) => this.view(user, r)));
  }

  /** Red flags from the last week that nobody has followed up yet, for athletes the user can see. */
  async flags(user: AuthUser, q: { squadId?: string }) {
    const filter = await this.policy.athleteFilter(user, 'athletes.view');
    const from = isoDate(addDays(istToday(this.now()), -6));
    const rows = await this.db
      .select({ row: s.wellnessCheckins, nameEn: s.athletes.nameEn, nameHi: s.athletes.nameHi })
      .from(s.wellnessCheckins)
      .innerJoin(s.athletes, eq(s.athletes.id, s.wellnessCheckins.athleteId))
      .where(
        and(
          isNull(s.wellnessCheckins.deletedAt),
          eq(s.wellnessCheckins.redFlag, 1),
          isNull(s.wellnessCheckins.followedUpAt),
          gte(s.wellnessCheckins.checkinDate, from),
          filter,
          q.squadId
            ? inArray(
                s.wellnessCheckins.athleteId,
                this.db
                  .select({ id: s.enrolments.athleteId })
                  .from(s.enrolments)
                  .where(
                    and(
                      eq(s.enrolments.squadId, q.squadId),
                      eq(s.enrolments.status, 'active'),
                      isNull(s.enrolments.deletedAt),
                    ),
                  ),
              )
            : undefined,
        ),
      )
      .orderBy(desc(s.wellnessCheckins.checkinDate));
    return Promise.all(
      rows.map(async (r) => ({
        ...(await this.view(user, r.row)),
        athleteName: r.nameEn,
        athleteNameHi: r.nameHi,
      })),
    );
  }

  async followUp(user: AuthUser, id: string) {
    const [current] = await this.db.select().from(s.wellnessCheckins).where(eq(s.wellnessCheckins.id, id));
    if (!current) throw new NotFoundError('Check-in');
    await this.policy.assertAthlete(user, 'training.record', current.athleteId);
    const [row] = await this.db
      .update(s.wellnessCheckins)
      .set({ followedUpBy: user.userId, followedUpAt: new Date(), updatedAt: new Date() })
      .where(eq(s.wellnessCheckins.id, id))
      .returning();
    return this.view(user, row!);
  }

  private view(user: AuthUser, r: WellnessRow) {
    return maskFields(this.policy, user, 'wellness', {
      id: r.id,
      athleteId: r.athleteId,
      checkinDate: r.checkinDate,
      sleep: r.sleep,
      fatigue: r.fatigue,
      soreness: r.soreness,
      stress: r.stress,
      mood: r.mood,
      redFlag: r.redFlag === 1,
      note: r.note,
      followedUpAt: r.followedUpAt?.toISOString() ?? null,
    });
  }
}
