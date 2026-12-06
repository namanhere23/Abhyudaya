import { boolean, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { Language, Role, ScopeLevel } from '@khel/core';
import { isDemo, pk, timestamps, ts } from './_common';

export const users = pgTable('users', {
  id: pk(),
  phone: text('phone').unique(),
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull(),
  displayNameHi: text('display_name_hi'),
  preferredLang: text('preferred_lang').$type<Language>().notNull().default('en'),
  requiresOtp: boolean('requires_otp').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: ts('last_login_at'),
  isDemo: isDemo(),
  ...timestamps,
});

/**
 * Position-based accounts (PRD FR-ADM-01): "District Sports Officer, Barabanki". A transfer hands the
 * position (scope + open cases) to a new holder in one action.
 */
export const positions = pgTable(
  'positions',
  {
    id: pk(),
    title: text('title').notNull(),
    titleHi: text('title_hi'),
    role: text('role').$type<Role>().notNull(),
    scopeLevel: text('scope_level').$type<ScopeLevel>().notNull(),
    /** id of the division / district / institution / squad / athlete / guardian; null for state */
    scopeId: uuid('scope_id'),
    holderUserId: uuid('holder_user_id').references(() => users.id, { onDelete: 'cascade' }),
    isActive: boolean('is_active').notNull().default(true),
    /** Selection-panel and break-glass style positions expire. */
    expiresAt: ts('expires_at'),
    isDemo: isDemo(),
    ...timestamps,
  },
  (t) => [index('positions_holder_idx').on(t.holderUserId)],
);

export const otpCodes = pgTable(
  'otp_codes',
  {
    id: pk(),
    phone: text('phone').notNull(),
    codeHash: text('code_hash').notNull(),
    purpose: text('purpose').notNull().default('sign_in'),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: ts('expires_at').notNull(),
    consumedAt: ts('consumed_at'),
    ...timestamps,
  },
  (t) => [index('otp_phone_idx').on(t.phone)],
);

export const devices = pgTable(
  'devices',
  {
    id: pk(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    name: text('name'),
    secretHash: text('secret_hash'),
    pinHash: text('pin_hash'),
    pushToken: text('push_token'),
    lastSeenAt: ts('last_seen_at'),
    revokedAt: ts('revoked_at'),
    otpVerifiedAt: ts('otp_verified_at'),
    ...timestamps,
  },
  (t) => [index('devices_user_id_idx').on(t.userId)],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: pk(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    positionId: uuid('position_id'),
    deviceId: uuid('device_id'),
    expiresAt: ts('expires_at').notNull(),
    revokedAt: ts('revoked_at'),
    replacedBy: uuid('replaced_by'),
    ...timestamps,
  },
  (t) => [
    index('refresh_tokens_user_id_idx').on(t.userId),
    uniqueIndex('refresh_token_hash_idx').on(t.tokenHash),
    index('refresh_family_idx').on(t.familyId),
  ],
);

/** Emergency out-of-scope access (PRD §20.4): reason required, 24 h, reviewed. */
export const breakGlassGrants = pgTable(
  'break_glass_grants',
  {
    id: pk(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    subjectType: text('subject_type').notNull(),
    subjectId: uuid('subject_id').notNull(),
    reason: text('reason').notNull(),
    expiresAt: ts('expires_at').notNull(),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: ts('reviewed_at'),
    ...timestamps,
  },
  (t) => [index('break_glass_grants_user_id_idx').on(t.userId)],
);

export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    id: pk(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    digest: boolean('digest').notNull().default(false),
    settings: jsonb('settings').$type<Record<string, unknown>>().default({}),
    ...timestamps,
  },
  (t) => [uniqueIndex('notif_pref_user_channel').on(t.userId, t.channel)],
);

export type PositionRow = typeof positions.$inferSelect;
export type UserRow = typeof users.$inferSelect;
