import { and, desc, eq } from 'drizzle-orm';
import { athleteUpdateSchema, type AthleteUpdate } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { translate, type Lang } from '@khel/i18n';
import { ConflictError, NotFoundError, RuleViolationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { RECOMPUTE_TOPIC } from '../assessment/service';
import type { ConfigService } from '../config/service';
import type { NotificationService } from '../notifications/service';
import type { AthleteService } from './athletes';

/** Profile fields by their column name (as `registry.correctable_fields` lists them) → the update key. */
const FIELD_KEYS = {
  name_en: 'nameEn',
  name_hi: 'nameHi',
  date_of_birth: 'dateOfBirth',
  sex: 'sex',
  school: 'school',
  school_class: 'schoolClass',
  para_classification: 'paraClassification',
} as const satisfies Record<string, keyof AthleteUpdate>;
export type CorrectableField = keyof typeof FIELD_KEYS;
export const CORRECTABLE_FIELDS = Object.keys(FIELD_KEYS) as CorrectableField[];

export type CorrectionStatus = 'pending' | 'approved' | 'rejected';

export interface CorrectionRow {
  id: string;
  athleteId: string;
  athleteHumanId: string;
  athleteName: string;
  athleteNameHi: string | null;
  field: string;
  oldValue: string | null;
  newValue: string;
  status: CorrectionStatus;
  decisionReason: string | null;
  decidedAt: Date | null;
  createdAt: Date;
}

const asText = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));

/**
 * Profile corrections requested by an athlete or guardian and approved by the institution head (FR-REG-10).
 * The request, the decision and the change are each audited. An approved change goes through the athlete
 * service in the same transaction, so its version check, the minor-needs-a-guardian rule and name
 * normalisation all apply. A record edited since the request is refused as stale.
 */
export class CorrectionService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly athletes: AthleteService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async request(user: AuthUser, athleteId: string, input: { field: string; newValue: string }) {
    await this.policy.assertAthlete(user, 'corrections.request', athleteId);
    return this.db.transaction(async (tx) => {
      const field = await this.allowed(input.field, tx);
      const parsed = this.parse(field, input.newValue);
      const [athlete] = await tx.select().from(s.athletes).where(eq(s.athletes.id, athleteId));
      if (!athlete) throw new NotFoundError('Athlete');
      const oldValue = asText(athlete[FIELD_KEYS[field]]);
      const newValue = asText(parsed);
      if (oldValue === newValue)
        throw new RuleViolationError('no_change', 'The profile already shows this value', [
          { path: 'newValue', message: 'Same as the current value' },
        ]);
      const [open] = await tx
        .select({ id: s.profileCorrections.id })
        .from(s.profileCorrections)
        .where(
          and(
            eq(s.profileCorrections.athleteId, athleteId),
            eq(s.profileCorrections.field, field),
            eq(s.profileCorrections.status, 'pending'),
          ),
        );
      if (open)
        throw new RuleViolationError('correction_pending', 'A correction of this field is already waiting');

      const [row] = await tx
        .insert(s.profileCorrections)
        .values({ athleteId, requestedByUserId: user.userId, field, oldValue, newValue: newValue ?? '' })
        .returning();
      await this.audit.append(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'correction.requested',
          objectType: 'athlete',
          objectId: athleteId,
          details: { correctionId: row!.id, field, oldValue, newValue },
          isDemo: user.demo,
        },
        tx,
      );
      // The institution head decides; they hear of it at once.
      const heads = athlete.primaryInstitutionId
        ? await tx
            .select({ userId: s.positions.holderUserId })
            .from(s.positions)
            .where(
              and(
                eq(s.positions.role, 'institution_head'),
                eq(s.positions.scopeId, athlete.primaryInstitutionId),
                eq(s.positions.isActive, true),
              ),
            )
        : [];
      for (const h of heads)
        if (h.userId)
          await this.notifications.notify(
            h.userId,
            'correction_requested',
            (l) => ({ athlete: this.name(athlete, l), field: this.fieldLabel(l, field) }),
            { link: '/registry/corrections', institutionId: athlete.primaryInstitutionId },
            tx,
            this.now(),
          );
      return { id: row!.id, status: row!.status };
    });
  }

  /** Corrections the user may decide (or, for an athlete or guardian, their own), newest first. */
  async list(
    user: AuthUser,
    opts: { status?: CorrectionStatus; athleteId?: string } = {},
  ): Promise<CorrectionRow[]> {
    const own = (await this.policy.ruleFor(user.role, 'corrections.decide')) === undefined;
    const filter = await this.policy.athleteFilter(user, own ? 'corrections.request' : 'corrections.decide');
    const c = s.profileCorrections;
    const rows = await this.db
      .select({
        id: c.id,
        athleteId: c.athleteId,
        athleteHumanId: s.athletes.humanId,
        athleteName: s.athletes.nameEn,
        athleteNameHi: s.athletes.nameHi,
        field: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
        status: c.status,
        decisionReason: c.decisionReason,
        decidedAt: c.decidedAt,
        createdAt: c.createdAt,
      })
      .from(c)
      .innerJoin(s.athletes, eq(s.athletes.id, c.athleteId))
      .where(
        and(
          filter,
          opts.status ? eq(c.status, opts.status) : undefined,
          opts.athleteId ? eq(c.athleteId, opts.athleteId) : undefined,
        ),
      )
      .orderBy(desc(c.createdAt))
      .limit(500);
    return rows;
  }

  async decide(user: AuthUser, id: string, input: { approve: boolean; reason?: string | null }) {
    const [found] = await this.db.select().from(s.profileCorrections).where(eq(s.profileCorrections.id, id));
    if (!found) throw new NotFoundError('Correction');
    await this.policy.assertAthlete(user, 'corrections.decide', found.athleteId);
    const reason = input.reason?.trim() || null;
    if (!input.approve && !reason)
      throw new RuleViolationError('reason_required', 'Say why the correction is not accepted', [
        { path: 'reason', message: 'Required when rejecting' },
      ]);

    return this.db.transaction(async (tx) => {
      // Locks the request: two people deciding at once cannot both apply it.
      const [c] = await tx
        .select()
        .from(s.profileCorrections)
        .where(and(eq(s.profileCorrections.id, id), eq(s.profileCorrections.status, 'pending')))
        .for('update');
      if (!c) throw new RuleViolationError('already_decided', 'This correction has already been decided');
      const [athlete] = await tx.select().from(s.athletes).where(eq(s.athletes.id, c.athleteId));
      if (!athlete) throw new NotFoundError('Athlete');
      const field = c.field as CorrectableField;

      if (input.approve) {
        const key = FIELD_KEYS[field];
        if (!key)
          throw new RuleViolationError('field_not_correctable', `${c.field} cannot be corrected here`);
        if (asText(athlete[key]) !== c.oldValue)
          throw new ConflictError(
            'The profile changed after this correction was requested. Reject it and ask for a new one.',
            'stale_correction',
          );
        const patch = { version: athlete.version, [key]: this.parse(field, c.newValue) } as AthleteUpdate;
        await this.athletes.update(user, c.athleteId, patch, tx);
        await this.audit.append(
          {
            actorUserId: user.userId,
            actorRole: user.role,
            action: 'athlete.update',
            objectType: 'athlete',
            objectId: c.athleteId,
            details: { fields: [key], via: 'correction', correctionId: c.id },
            isDemo: user.demo,
          },
          tx,
        );
        // Age drives norms, bands and status: recompute the athlete's analytics.
        if (field === 'date_of_birth')
          await tx.insert(s.outbox).values({ topic: RECOMPUTE_TOPIC, payload: { athleteId: c.athleteId } });
      }

      const status: CorrectionStatus = input.approve ? 'approved' : 'rejected';
      const now = this.now();
      await tx
        .update(s.profileCorrections)
        .set({ status, decidedBy: user.userId, decisionReason: reason, decidedAt: now, updatedAt: now })
        .where(eq(s.profileCorrections.id, id));
      await this.audit.append(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: `correction.${status}`,
          objectType: 'athlete',
          objectId: c.athleteId,
          details: { correctionId: c.id, field, oldValue: c.oldValue, newValue: c.newValue, reason },
          isDemo: user.demo,
        },
        tx,
      );
      if (c.requestedByUserId)
        await this.notifications.notify(
          c.requestedByUserId,
          `correction_${status}`,
          (l) => ({
            athlete: this.name(athlete, l),
            field: this.fieldLabel(l, field),
            value: c.newValue,
            reason: reason ?? '',
          }),
          { link: '/portal', institutionId: athlete.primaryInstitutionId },
          tx,
          now,
        );
      return { id, status };
    });
  }

  /** The configured fields this version knows how to apply. */
  async fields(): Promise<CorrectableField[]> {
    const allowed = await this.config.get<string[]>('registry.correctable_fields');
    return allowed.filter((f): f is CorrectableField => f in FIELD_KEYS);
  }

  private async allowed(field: string, ex: DbOrTx): Promise<CorrectableField> {
    const allowed = await this.config.get<string[]>('registry.correctable_fields', ex);
    if (!allowed.includes(field) || !(field in FIELD_KEYS))
      throw new RuleViolationError('field_not_correctable', `${field} cannot be corrected here`, [
        { path: 'field', message: `One of: ${allowed.join(', ')}` },
      ]);
    return field as CorrectableField;
  }

  /** The new value checked by the same rule as a direct edit of that field. */
  private parse(field: CorrectableField, value: string): unknown {
    const key = FIELD_KEYS[field];
    const res = athleteUpdateSchema.shape[key].safeParse(value.trim());
    if (!res.success || res.data === undefined)
      throw new RuleViolationError('invalid_value', `That is not a valid value for ${field}`, [
        { path: 'newValue', message: res.error?.issues[0]?.message ?? 'Invalid value' },
      ]);
    return res.data;
  }

  private fieldLabel(lang: Lang, field: string) {
    return translate(lang, `corrections.fields.${field}`);
  }

  private name(a: { nameEn: string; nameHi: string | null }, lang: Lang) {
    return lang === 'hi' ? (a.nameHi ?? a.nameEn) : a.nameEn;
  }
}
