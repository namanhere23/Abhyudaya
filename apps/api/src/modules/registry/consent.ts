import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { eraseWearableData } from '../wearables/privacy';
import {
  activePurposes,
  consentStatusOf,
  normalisePhone,
  type ConsentInput,
  type ConsentPurpose,
} from '@khel/core';
import { translate, type Lang } from '@khel/i18n';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import type { Adapters } from '../../adapters';
import type { Env } from '../../env';
import { randomDigits, safeEqualHex, secretHash } from '../../lib/canonical';
import { ForbiddenError, NotFoundError, RuleViolationError, ValidationError } from '../../lib/errors';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';

const OTP_PURPOSE = 'consent';
const VERIFIED: unique symbol = Symbol('verified-otp');

/** A consent code checked by `verifyOtp`; only that method can make one. */
export interface VerifiedOtp {
  readonly [VERIFIED]: true;
  otpId: string;
  phone: string;
}

const otpInvalid = (detail: string) =>
  new RuleViolationError('consent_otp_invalid', detail, [{ path: 'consent.otpCode', message: detail }]);

/** Kinds of capture that need a consent purpose (config `consent.capture_purposes`). */
export type CaptureKind = 'attendance' | 'result' | 'competition_result' | 'wellness' | 'video';

/** What capture services need from consent: a check before each write. */
export interface CaptureGate {
  gate(athleteId: string, kind: CaptureKind, ex?: DbOrTx): Promise<void>;
}

/**
 * Consent registry and gate (PRD FR-REG-08). The purposes in force are copied onto the athlete row so lists,
 * devices (via sync) and the gate read one field; `consents` keeps the full history.
 */
export class ConsentService implements CaptureGate {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly config: ConfigService,
    private readonly adapters: Adapters,
  ) {}

  /* --------------------------------- gate --------------------------------- */

  /** A check for lists (rosters, test-day queues): may this kind be captured for an athlete with these purposes? */
  async capturePredicate(
    kind: CaptureKind,
    ex: DbOrTx = this.db,
  ): Promise<(purposes: readonly string[]) => boolean> {
    const purpose = await this.requiredPurpose(kind, ex);
    if (!purpose) return () => true;
    return (purposes) => purposes.includes(purpose);
  }

  /** Throws `consent_required` unless the athlete's consent (or a Directorate legal basis) covers this capture. */
  async gate(athleteId: string, kind: CaptureKind, ex: DbOrTx = this.db): Promise<void> {
    const purpose = await this.requiredPurpose(kind, ex);
    if (!purpose) return;
    const [row] = await ex
      .select({ purposes: s.athletes.consentPurposes })
      .from(s.athletes)
      .where(eq(s.athletes.id, athleteId));
    if (!row) throw new NotFoundError('Athlete');
    if (!row.purposes.includes(purpose))
      throw new RuleViolationError(
        'consent_required',
        `No consent for ${purpose.replace(/_/g, ' ')}: only registration data can be kept for this athlete`,
      );
  }

  /** Required purpose after applying the configured legal basis, also cached for offline capture. */
  async requiredPurpose(kind: CaptureKind, ex: DbOrTx = this.db) {
    const map = await this.config.get<Record<string, ConsentPurpose>>('consent.capture_purposes', ex);
    const purpose = map[kind];
    if (!purpose) return null;
    const legalBasis = await this.config.get<ConsentPurpose[]>('consent.legal_basis_purposes', ex);
    return legalBasis.includes(purpose) ? null : purpose;
  }

  /** Recomputes the purposes in force from `consents` and stores them on the athlete. */
  async refresh(athleteId: string, ex: DbOrTx): Promise<ConsentPurpose[]> {
    const rows = await ex.select().from(s.consents).where(eq(s.consents.athleteId, athleteId));
    const purposes = activePurposes(rows);
    const live = rows.some((r) => !r.deletedAt);
    await ex
      .update(s.athletes)
      .set({
        consentPurposes: purposes,
        consentStatus: consentStatusOf(purposes, live),
        updatedAt: new Date(),
      })
      .where(eq(s.athletes.id, athleteId));
    if (!purposes.includes('development_monitoring')) await eraseWearableData(ex, athleteId);
    return purposes;
  }

  /* ------------------------------ guardian OTP ------------------------------ */

  private otpHash(phone: string, code: string) {
    return secretHash(this.env.JWT_SECRET, 'otp', phone, OTP_PURPOSE, code);
  }

  /** Sends a consent code to the guardian's phone. Only consent codes for that phone are replaced. */
  async sendOtp(phone: string, athleteName: string, lang: Lang = 'hi') {
    const to = normalisePhone(phone);
    if (!to) throw new ValidationError('Enter a 10-digit mobile number');
    const ttl = await this.config.getNumber('auth.otp_ttl_seconds');
    await this.db
      .update(s.otpCodes)
      .set({ consumedAt: new Date() })
      .where(
        and(eq(s.otpCodes.phone, to), eq(s.otpCodes.purpose, OTP_PURPOSE), isNull(s.otpCodes.consumedAt)),
      );
    const code = randomDigits(6);
    const [row] = await this.db
      .insert(s.otpCodes)
      .values({
        phone: to,
        purpose: OTP_PURPOSE,
        codeHash: this.otpHash(to, code),
        expiresAt: new Date(Date.now() + ttl * 1000),
      })
      .returning({ id: s.otpCodes.id });
    const minutes = Math.round(ttl / 60);
    await this.adapters.sms.send(
      to,
      'consent_otp',
      translate(lang, 'sms.consentOtp', { code, minutes, name: athleteName }),
    );
    return { otpId: row!.id, expiresIn: ttl, ...(this.env.DEMO_MODE ? { demoCode: code } : {}) };
  }

  /**
   * Checks a consent code before the write's transaction opens, so a wrong guess is counted (and kept) even
   * though the request then fails. The code is used up inside the transaction by `record`, so a registration
   * refused for another reason (say, a possible duplicate) can be retried with the same code.
   */
  async verifyOtp(input: ConsentInput | null | undefined): Promise<VerifiedOtp | null> {
    if (!input || input.method === 'other_legal_basis') return null;
    const maxAttempts = await this.config.getNumber('auth.otp_max_attempts');
    const [otp] = await this.db
      .select()
      .from(s.otpCodes)
      .where(
        and(
          eq(s.otpCodes.id, input.otpId!),
          eq(s.otpCodes.purpose, OTP_PURPOSE),
          isNull(s.otpCodes.consumedAt),
        ),
      );
    if (!otp || otp.expiresAt.getTime() < Date.now() || otp.attempts >= maxAttempts)
      throw otpInvalid('The consent code has expired. Send a new one.');
    if (!safeEqualHex(this.otpHash(otp.phone, input.otpCode!), otp.codeHash)) {
      await this.db
        .update(s.otpCodes)
        .set({ attempts: otp.attempts + 1 })
        .where(eq(s.otpCodes.id, otp.id));
      throw otpInvalid('That consent code is not correct.');
    }
    return { [VERIFIED]: true, otpId: otp.id, phone: otp.phone };
  }

  /** Uses up a verified code; a second use (a replay or a race) finds it already consumed. */
  private async consumeOtp(v: VerifiedOtp, ex: DbOrTx): Promise<string> {
    const [row] = await ex
      .update(s.otpCodes)
      .set({ consumedAt: new Date() })
      .where(and(eq(s.otpCodes.id, v.otpId), isNull(s.otpCodes.consumedAt)))
      .returning({ phone: s.otpCodes.phone });
    if (!row) throw otpInvalid('The consent code has already been used. Send a new one.');
    return row.phone;
  }

  /* ------------------------------ record / withdraw ------------------------------ */

  /**
   * Records a consent. The code must have gone to one of the athlete's guardians (or the adult athlete's own
   * phone); the guardian it reached is stored with the consent.
   */
  async record(
    user: AuthUser,
    athleteId: string,
    input: ConsentInput,
    verified: VerifiedOtp | null,
    ex: DbOrTx,
  ) {
    const [notice] = await ex
      .select()
      .from(s.consentNotices)
      .where(eq(s.consentNotices.version, input.noticeVersion));
    if (!notice)
      throw new ValidationError('Unknown consent notice version', [
        { path: 'consent.noticeVersion', message: 'Unknown notice version' },
      ]);
    let guardianId: string | null = null;
    let otpVerifiedAt: Date | null = null;
    if (input.method === 'other_legal_basis') {
      // Another legal basis is a Directorate decision, not something a coach can declare (FR-REG-08 [C]).
      if (user.scopeLevel !== 'state')
        throw new ForbiddenError('Only the Directorate can record another legal basis');
    } else {
      if (!verified || verified.otpId !== input.otpId) throw otpInvalid('Check the consent code first.');
      const phone = await this.consumeOtp(verified, ex);
      const guardians = await ex
        .select({ id: s.guardians.id, phone: s.guardians.phone })
        .from(s.guardians)
        .where(and(eq(s.guardians.athleteId, athleteId), isNull(s.guardians.deletedAt)));
      const [athlete] = await ex
        .select({ phone: s.athletes.phone })
        .from(s.athletes)
        .where(eq(s.athletes.id, athleteId));
      guardianId = guardians.find((g) => normalisePhone(g.phone) === phone)?.id ?? null;
      if (!guardianId && normalisePhone(athlete?.phone) !== phone)
        throw new RuleViolationError(
          'consent_phone_mismatch',
          'The code was not sent to a guardian of this athlete',
          [{ path: 'consent.otpCode', message: 'Send the code to a guardian listed for this athlete' }],
        );
      otpVerifiedAt = new Date();
    }
    const [row] = await ex
      .insert(s.consents)
      .values({
        athleteId,
        guardianId,
        noticeVersion: input.noticeVersion,
        purposes: input.purposes,
        method: input.method,
        otpVerifiedAt,
        recordedBy: user.userId,
      })
      .returning();
    await this.refresh(athleteId, ex);
    return row!;
  }

  /** Withdraws purposes from the consent in force; capture stops at the next sync of each device. */
  async withdraw(athleteId: string, purposes: ConsentPurpose[], ex: DbOrTx) {
    const [latest] = await ex
      .select()
      .from(s.consents)
      .where(and(eq(s.consents.athleteId, athleteId), isNull(s.consents.deletedAt)))
      .orderBy(desc(s.consents.givenAt))
      .limit(1);
    if (!latest) throw new RuleViolationError('no_consent', 'There is no consent to withdraw');
    const withdrawn = [...new Set([...latest.withdrawnPurposes, ...purposes])];
    await ex
      .update(s.consents)
      .set({ withdrawnPurposes: withdrawn, withdrawnAt: new Date(), updatedAt: new Date() })
      .where(eq(s.consents.id, latest.id));
    return this.refresh(athleteId, ex);
  }

  async history(athleteId: string, ex: DbOrTx = this.db) {
    return ex
      .select({
        id: s.consents.id,
        noticeVersion: s.consents.noticeVersion,
        purposes: s.consents.purposes,
        withdrawnPurposes: s.consents.withdrawnPurposes,
        method: s.consents.method,
        givenAt: s.consents.givenAt,
        withdrawnAt: s.consents.withdrawnAt,
        otpVerifiedAt: s.consents.otpVerifiedAt,
        guardianName: sql<
          string | null
        >`(select g.name from guardians g where g.id = ${s.consents.guardianId})`,
      })
      .from(s.consents)
      .where(and(eq(s.consents.athleteId, athleteId), isNull(s.consents.deletedAt)))
      .orderBy(desc(s.consents.givenAt));
  }
}
