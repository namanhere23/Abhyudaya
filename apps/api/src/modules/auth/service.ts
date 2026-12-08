import { deviceSecret } from '../../lib/device-secret';
import { and, asc, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { PositionSummary, TokenResponse, UserSummary } from '@khel/core';
import { schema as s, verifyPassword, type Db } from '@khel/db';
import { translate, type Lang } from '@khel/i18n';
import type { Adapters } from '../../adapters';
import type { Env } from '../../env';
import { randomDigits, randomToken, safeEqualHex, secretHash, sha256Hex } from '../../lib/canonical';
import { ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../../lib/errors';
import type { TokenSigner } from '../../lib/tokens';
import type { AuditService } from '../../plugins/audit';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';

type UserRow = typeof s.users.$inferSelect;
type PositionRow = typeof s.positions.$inferSelect;
type OtpPurpose = 'sign_in' | 'password_login';
/** Stored instead of a code hash when an outside verifier (Twilio Verify) owns the code. */
const EXTERNAL_CODE = 'external:';

export interface RequestMeta {
  ip?: string;
  platform?: 'web' | 'android' | 'ios';
  deviceName?: string;
}

const toUser = (u: UserRow): UserSummary => ({
  id: u.id,
  displayName: u.displayName,
  displayNameHi: u.displayNameHi,
  phone: u.phone,
  email: u.email,
  preferredLang: u.preferredLang,
});
const toPosition = (p: PositionRow): PositionSummary => ({
  id: p.id,
  title: p.title,
  titleHi: p.titleHi,
  role: p.role,
  scopeLevel: p.scopeLevel,
  scopeId: p.scopeId,
});

/** Sign-in, sessions and devices (PRD §20.1). */
export class AuthService {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly config: ConfigService,
    private readonly adapters: Adapters,
    private readonly tokens: TokenSigner,
    private readonly audit: AuditService,
  ) {}

  private otpHash(phone: string, purpose: OtpPurpose, code: string) {
    return secretHash(this.env.JWT_SECRET, 'otp', phone, purpose, code);
  }

  /* --------------------------------- OTP --------------------------------- */

  private async issueOtp(user: UserRow, purpose: OtpPurpose) {
    const phone = user.phone!;
    const ttl = await this.config.getNumber('auth.otp_ttl_seconds');
    const lang = (user.preferredLang ?? 'en') as Lang;
    // Demo people have synthetic numbers no SMS can reach: they keep the API's own (on-screen) codes.
    const verifier = user.isDemo ? undefined : this.adapters.otp;
    // An outside verifier sends first: if it cannot, the earlier code for this phone stays usable.
    if (verifier) await verifier.start(phone, lang);
    await this.db
      .update(s.otpCodes)
      .set({ consumedAt: new Date() })
      .where(and(eq(s.otpCodes.phone, phone), isNull(s.otpCodes.consumedAt)));
    const code = verifier ? null : randomDigits(6);
    const [row] = await this.db
      .insert(s.otpCodes)
      .values({
        phone,
        purpose,
        codeHash: code ? this.otpHash(phone, purpose, code) : EXTERNAL_CODE + verifier!.name,
        expiresAt: new Date(Date.now() + ttl * 1000),
      })
      .returning({ id: s.otpCodes.id });
    if (code)
      await this.adapters.sms.send(
        phone,
        'otp',
        translate(lang, 'sms.otp', { code, minutes: Math.round(ttl / 60) }),
      );
    return { id: row!.id, code, ttl };
  }

  /** Always answers the same way so the endpoint cannot be used to discover registered numbers. */
  async requestOtp(phone: string) {
    const ttl = await this.config.getNumber('auth.otp_ttl_seconds');
    const [user] = await this.db
      .select()
      .from(s.users)
      .where(and(eq(s.users.phone, phone), eq(s.users.isActive, true)));
    if (!user || user.passwordHash) return { sent: true, expiresIn: ttl };
    const otp = await this.issueOtp(user, 'sign_in');
    return {
      sent: true,
      expiresIn: ttl,
      ...(this.env.DEMO_MODE && otp.code ? { demoCode: otp.code } : {}),
    };
  }

  /** Checks a code against its stored hash, or asks the outside verifier that sent it. */
  private async codeMatches(otp: typeof s.otpCodes.$inferSelect, purpose: OtpPurpose, code: string) {
    if (!otp.codeHash.startsWith(EXTERNAL_CODE))
      return safeEqualHex(this.otpHash(otp.phone, purpose, code), otp.codeHash);
    // Sent by a verifier that is no longer configured: nobody can check it.
    if (!this.adapters.otp) throw new UnauthorizedError('The code has expired. Request a new one.');
    return this.adapters.otp.check(otp.phone, code);
  }

  private async consumeOtp(where: { phone?: string; id?: string }, purpose: OtpPurpose, code: string) {
    const maxAttempts = await this.config.getNumber('auth.otp_max_attempts');
    const cond = where.id ? eq(s.otpCodes.id, where.id) : eq(s.otpCodes.phone, where.phone!);
    const [otp] = await this.db
      .select()
      .from(s.otpCodes)
      .where(and(cond, eq(s.otpCodes.purpose, purpose), isNull(s.otpCodes.consumedAt)))
      .orderBy(desc(s.otpCodes.createdAt))
      .limit(1);
    if (!otp || otp.expiresAt.getTime() < Date.now())
      throw new UnauthorizedError('The code has expired. Request a new one.');
    if (otp.attempts >= maxAttempts) {
      await this.db.update(s.otpCodes).set({ consumedAt: new Date() }).where(eq(s.otpCodes.id, otp.id));
      throw new UnauthorizedError('Too many wrong attempts. Request a new code.');
    }
    if (!(await this.codeMatches(otp, purpose, code))) {
      const attempts = otp.attempts + 1;
      await this.db
        .update(s.otpCodes)
        .set({ attempts, ...(attempts >= maxAttempts ? { consumedAt: new Date() } : {}) })
        .where(eq(s.otpCodes.id, otp.id));
      const remaining = Math.max(0, maxAttempts - attempts);
      throw new UnauthorizedError(
        remaining
          ? `That code is not correct. ${remaining} attempts left.`
          : 'Too many wrong attempts. Request a new code.',
      );
    }
    await this.db.update(s.otpCodes).set({ consumedAt: new Date() }).where(eq(s.otpCodes.id, otp.id));
    return otp;
  }

  async loginWithOtp(
    phone: string,
    code: string,
    meta: RequestMeta,
    positionId?: string,
  ): Promise<TokenResponse> {
    const [user] = await this.db
      .select()
      .from(s.users)
      .where(and(eq(s.users.phone, phone), eq(s.users.isActive, true)));
    if (!user || user.passwordHash) throw new UnauthorizedError('The code has expired. Request a new one.');
    try {
      await this.consumeOtp({ phone }, 'sign_in', code);
    } catch (err) {
      await this.audit.append({
        actorUserId: user.id,
        action: 'auth.login_failed',
        objectType: 'user',
        objectId: user.id,
        ip: meta.ip,
        details: { method: 'otp' },
        isDemo: user.isDemo,
      });
      throw err;
    }
    const deviceId = await this.registerDevice(user.id, meta);
    return this.startSession(user, positionId, deviceId, meta, 'otp');
  }

  /* ------------------------------ password ------------------------------ */

  async loginWithPassword(login: string, password: string, meta: RequestMeta) {
    const normalised = login.trim().toLowerCase();
    const phone = normalised.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '');
    const [user] = await this.db
      .select()
      .from(s.users)
      .where(and(or(eq(s.users.email, normalised), eq(s.users.phone, phone)), eq(s.users.isActive, true)));
    if (!user?.passwordHash || !verifyPassword(password, user.passwordHash)) {
      await this.audit.append({
        actorUserId: user?.id ?? null,
        action: 'auth.login_failed',
        objectType: 'user',
        objectId: user?.id ?? null,
        ip: meta.ip,
        details: { method: 'password' },
        isDemo: user?.isDemo ?? false,
      });
      throw new UnauthorizedError('Incorrect login or password');
    }
    if (user.requiresOtp) {
      if (!user.phone)
        throw new ForbiddenError(
          'This account needs a mobile number for the second step. Contact the MIS cell.',
        );
      const otp = await this.issueOtp(user, 'password_login');
      return {
        otpRequired: true as const,
        challengeId: otp.id,
        expiresIn: otp.ttl,
        ...(this.env.DEMO_MODE && otp.code ? { demoCode: otp.code } : {}),
      };
    }
    const deviceId = await this.registerDevice(user.id, meta);
    return {
      otpRequired: false as const,
      ...(await this.startSession(user, undefined, deviceId, meta, 'password')),
    };
  }

  async completePasswordOtp(
    challengeId: string,
    code: string,
    meta: RequestMeta,
    positionId?: string,
  ): Promise<TokenResponse> {
    const otp = await this.consumeOtp({ id: challengeId }, 'password_login', code);
    const [user] = await this.db
      .select()
      .from(s.users)
      .where(and(eq(s.users.phone, otp.phone), eq(s.users.isActive, true)));
    if (!user) throw new UnauthorizedError();
    const deviceId = await this.registerDevice(user.id, meta);
    return this.startSession(user, positionId, deviceId, meta, 'password+otp');
  }

  /* ------------------------------ sessions ------------------------------ */

  private async activePositions(userId: string): Promise<PositionRow[]> {
    return this.db
      .select()
      .from(s.positions)
      .where(
        and(
          eq(s.positions.holderUserId, userId),
          eq(s.positions.isActive, true),
          or(isNull(s.positions.expiresAt), gt(s.positions.expiresAt, new Date())),
        ),
      )
      .orderBy(asc(s.positions.createdAt));
  }

  private async registerDevice(userId: string, meta: RequestMeta): Promise<string | null> {
    if (!meta.platform || meta.platform === 'web') return null;
    const [row] = await this.db
      .insert(s.devices)
      .values({
        userId,
        platform: meta.platform,
        name: meta.deviceName ?? null,
        otpVerifiedAt: new Date(),
        lastSeenAt: new Date(),
      })
      .returning({ id: s.devices.id });
    return row!.id;
  }

  /** Issues an access token and a new refresh-token family for one of the user's positions. */
  async startSession(
    user: UserRow,
    positionId: string | undefined,
    deviceId: string | null,
    meta: RequestMeta,
    method: string,
  ): Promise<TokenResponse> {
    const positions = await this.activePositions(user.id);
    const position = positionId ? positions.find((p) => p.id === positionId) : positions[0];
    if (!position)
      throw new ForbiddenError(
        positionId
          ? 'You do not hold that position'
          : 'Your account has no active position. Contact your administrator.',
      );
    const response = await this.issue(user, position, positions, deviceId, crypto.randomUUID());
    if (deviceId && method !== 'switch_position')
      response.deviceSecret = deviceSecret(this.env.JWT_SECRET, deviceId);
    await this.db.update(s.users).set({ lastLoginAt: new Date() }).where(eq(s.users.id, user.id));
    await this.audit.append({
      actorUserId: user.id,
      actorRole: position.role,
      action: 'auth.login',
      objectType: 'user',
      objectId: user.id,
      deviceId,
      ip: meta.ip,
      details: { method, positionId: position.id },
      isDemo: user.isDemo,
    });
    return response;
  }

  private async issue(
    user: UserRow,
    position: PositionRow,
    positions: PositionRow[],
    deviceId: string | null,
    familyId: string,
  ): Promise<TokenResponse> {
    const accessMinutes = await this.config.getNumber('auth.access_token_minutes');
    const refreshDays = await this.config.getNumber('auth.refresh_token_days');
    const principal: AuthUser = {
      userId: user.id,
      positionId: position.id,
      role: position.role,
      scopeLevel: position.scopeLevel,
      scopeId: position.scopeId,
      deviceId,
      demo: user.isDemo,
    };
    const secret = randomToken(32);
    const [row] = await this.db
      .insert(s.refreshTokens)
      .values({
        userId: user.id,
        familyId,
        tokenHash: 'pending',
        positionId: position.id,
        deviceId,
        expiresAt: new Date(Date.now() + refreshDays * 86_400_000),
      })
      .returning({ id: s.refreshTokens.id });
    const refreshToken = `${row!.id}.${secret}`;
    await this.db
      .update(s.refreshTokens)
      .set({ tokenHash: sha256Hex(refreshToken) })
      .where(eq(s.refreshTokens.id, row!.id));
    return {
      accessToken: await this.tokens.sign(principal, accessMinutes * 60),
      refreshToken,
      expiresIn: accessMinutes * 60,
      deviceId,
      user: toUser(user),
      position: toPosition(position),
      positions: positions.map(toPosition),
    };
  }

  /** Rotating refresh: each token works once; presenting a used token revokes the whole family. */
  async refresh(refreshToken: string, meta: RequestMeta): Promise<TokenResponse> {
    const [row] = await this.db
      .select()
      .from(s.refreshTokens)
      .where(eq(s.refreshTokens.tokenHash, sha256Hex(refreshToken)));
    if (!row) throw new UnauthorizedError('Session expired');
    if (row.revokedAt || row.replacedBy) {
      await this.revokeFamily(row.familyId);
      await this.audit.append({
        actorUserId: row.userId,
        action: 'auth.refresh_reuse',
        objectType: 'session',
        objectId: row.familyId,
        ip: meta.ip,
        details: { tokenId: row.id },
      });
      throw new UnauthorizedError('Session ended for security reasons. Sign in again.');
    }
    if (row.expiresAt.getTime() < Date.now()) throw new UnauthorizedError('Session expired');
    const [user] = await this.db
      .select()
      .from(s.users)
      .where(and(eq(s.users.id, row.userId), eq(s.users.isActive, true)));
    if (!user) throw new UnauthorizedError('Account is inactive');
    if (row.deviceId) {
      const [device] = await this.db.select().from(s.devices).where(eq(s.devices.id, row.deviceId));
      if (!device || device.revokedAt) throw new UnauthorizedError('This device was signed out');
      await this.db.update(s.devices).set({ lastSeenAt: new Date() }).where(eq(s.devices.id, device.id));
    }
    const positions = await this.activePositions(user.id);
    const position = positions.find((p) => p.id === row.positionId) ?? positions[0];
    if (!position) throw new UnauthorizedError('Your account has no active position');
    // Mark the presented token used first, so a concurrent second use is detected as reuse.
    const claimed = await this.db
      .update(s.refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(s.refreshTokens.id, row.id), isNull(s.refreshTokens.revokedAt)))
      .returning({ id: s.refreshTokens.id });
    if (!claimed.length) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedError('Session ended for security reasons. Sign in again.');
    }
    const response = await this.issue(user, position, positions, row.deviceId, row.familyId);
    const [next] = await this.db
      .select({ id: s.refreshTokens.id })
      .from(s.refreshTokens)
      .where(eq(s.refreshTokens.tokenHash, sha256Hex(response.refreshToken)));
    await this.db.update(s.refreshTokens).set({ replacedBy: next!.id }).where(eq(s.refreshTokens.id, row.id));
    return response;
  }

  async revokeFamily(familyId: string) {
    await this.db
      .update(s.refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(s.refreshTokens.familyId, familyId), isNull(s.refreshTokens.revokedAt)));
  }

  async logout(refreshToken: string | undefined, user: AuthUser | null) {
    if (refreshToken) {
      const [row] = await this.db
        .select()
        .from(s.refreshTokens)
        .where(eq(s.refreshTokens.tokenHash, sha256Hex(refreshToken)));
      if (row && (!user || row.userId === user.userId)) await this.revokeFamily(row.familyId);
    }
  }

  async switchPosition(user: AuthUser, positionId: string, meta: RequestMeta): Promise<TokenResponse> {
    const [row] = await this.db
      .select()
      .from(s.users)
      .where(and(eq(s.users.id, user.userId), eq(s.users.isActive, true)));
    if (!row) throw new UnauthorizedError();
    return this.startSession(row, positionId, user.deviceId, meta, 'switch_position');
  }

  /** DEMO_MODE only: sign in as any demo persona without OTP (guided demos, PRD App. C). */
  async demoLogin(positionId: string, meta: RequestMeta): Promise<TokenResponse> {
    if (!this.env.DEMO_MODE) throw new NotFoundError('Route');
    const [pos] = await this.db.select().from(s.positions).where(eq(s.positions.id, positionId));
    if (!pos?.holderUserId || !pos.isDemo) throw new NotFoundError('Demo persona');
    const [user] = await this.db.select().from(s.users).where(eq(s.users.id, pos.holderUserId));
    if (!user?.isDemo) throw new NotFoundError('Demo persona');
    return this.startSession(user, pos.id, null, meta, 'demo_persona');
  }

  async demoPersonas() {
    if (!this.env.DEMO_MODE) throw new NotFoundError('Route');
    return this.db
      .select({
        positionId: s.positions.id,
        title: s.positions.title,
        titleHi: s.positions.titleHi,
        role: s.positions.role,
        displayName: s.users.displayName,
        displayNameHi: s.users.displayNameHi,
      })
      .from(s.positions)
      .innerJoin(s.users, eq(s.users.id, s.positions.holderUserId))
      .where(and(eq(s.positions.isDemo, true), eq(s.positions.isActive, true)))
      .orderBy(asc(s.positions.role), asc(s.positions.title));
  }

  /* ------------------------------- devices ------------------------------- */

  async setPin(user: AuthUser, pin: string) {
    if (!user.deviceId) throw new ValidationError('A PIN can only be set from a registered mobile device');
    await this.db
      .update(s.devices)
      .set({ pinHash: secretHash(this.env.JWT_SECRET, 'pin', user.deviceId, pin) })
      .where(and(eq(s.devices.id, user.deviceId), eq(s.devices.userId, user.userId)));
  }

  async verifyPin(user: AuthUser, pin: string): Promise<boolean> {
    if (!user.deviceId) throw new ValidationError('No device in this session');
    const [device] = await this.db
      .select()
      .from(s.devices)
      .where(and(eq(s.devices.id, user.deviceId), eq(s.devices.userId, user.userId)));
    if (!device?.pinHash || device.revokedAt) return false;
    return safeEqualHex(secretHash(this.env.JWT_SECRET, 'pin', user.deviceId, pin), device.pinHash);
  }

  async revokeDevice(user: AuthUser, deviceId: string) {
    const updated = await this.db
      .update(s.devices)
      .set({ revokedAt: new Date() })
      .where(and(eq(s.devices.id, deviceId), eq(s.devices.userId, user.userId)))
      .returning({ id: s.devices.id });
    if (!updated.length) throw new NotFoundError('Device');
    await this.db
      .update(s.refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(s.refreshTokens.deviceId, deviceId), isNull(s.refreshTokens.revokedAt)));
  }

  async listDevices(user: AuthUser) {
    return this.db
      .select({
        id: s.devices.id,
        platform: s.devices.platform,
        name: s.devices.name,
        lastSeenAt: s.devices.lastSeenAt,
        revokedAt: s.devices.revokedAt,
        createdAt: s.devices.createdAt,
      })
      .from(s.devices)
      .where(eq(s.devices.userId, user.userId))
      .orderBy(desc(s.devices.createdAt));
  }

  async me(user: AuthUser, capabilities: Record<string, string>) {
    const [row] = await this.db.select().from(s.users).where(eq(s.users.id, user.userId));
    if (!row) throw new UnauthorizedError();
    const positions = await this.activePositions(user.userId);
    const position = positions.find((p) => p.id === user.positionId);
    if (!position) throw new UnauthorizedError('Your position changed. Sign in again.');
    return {
      user: toUser(row),
      position: toPosition(position),
      positions: positions.map(toPosition),
      capabilities,
      demo: user.demo,
    };
  }

  /** Live (unrevoked, unexpired) refresh-token sessions of a user. */
  async liveSessionCount(userId: string): Promise<number> {
    const res = await this.db.execute(
      sql`select count(*)::int as n from refresh_tokens where user_id = ${userId} and revoked_at is null and expires_at > now()`,
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return Number((res as any).rows[0].n);
  }
}
