import { z } from 'zod';
import { ROLES, SCOPE_LEVELS } from '../codes';
import { normalizeIndianMobile } from '../text/phone';

/** Indian mobile number, 10 digits starting 6–9 (a leading +91 / 0 is stripped). */
export const loginPhoneSchema = z.string().transform((v, ctx) => {
  const phone = normalizeIndianMobile(v);
  if (phone === null) ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit mobile number' });
  return phone ?? v;
});

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code');

export const platformSchema = z.enum(['web', 'android', 'ios']);

export const otpRequestSchema = z.object({ phone: loginPhoneSchema });

export const otpVerifySchema = z.object({
  phone: loginPhoneSchema,
  code: otpCodeSchema,
  platform: platformSchema.default('web'),
  deviceName: z.string().max(120).optional(),
  positionId: z.uuid().optional(),
});

export const passwordLoginSchema = z.object({
  login: z.string().trim().min(3).max(200),
  password: z.string().min(1).max(200),
  platform: platformSchema.default('web'),
  deviceName: z.string().max(120).optional(),
});

export const passwordOtpSchema = z.object({
  challengeId: z.uuid(),
  code: otpCodeSchema,
  positionId: z.uuid().optional(),
});

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(400) });
export const switchPositionSchema = z.object({ positionId: z.uuid() });
export const pinSchema = z.object({ pin: z.string().regex(/^\d{4,6}$/, 'PIN must be 4–6 digits') });

export const positionSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  titleHi: z.string().nullable(),
  role: z.enum(ROLES),
  scopeLevel: z.enum(SCOPE_LEVELS),
  scopeId: z.uuid().nullable(),
});
export type PositionSummary = z.infer<typeof positionSummarySchema>;

export const userSummarySchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  displayNameHi: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  preferredLang: z.enum(['en', 'hi']),
});
export type UserSummary = z.infer<typeof userSummarySchema>;

export const tokenResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int(),
  deviceId: z.uuid().nullable(),
  /** Returned once, at sign-in on a mobile device: the key it signs sync pushes with (ADR-0002). */
  deviceSecret: z.string().optional(),
  user: userSummarySchema,
  position: positionSummarySchema,
  positions: z.array(positionSummarySchema),
});
export type TokenResponse = z.infer<typeof tokenResponseSchema>;

export const otpRequestResponseSchema = z.object({
  sent: z.boolean(),
  expiresIn: z.number().int(),
  /** Only present when the server runs in DEMO_MODE (never in production). */
  demoCode: z.string().optional(),
});

export const passwordLoginResponseSchema = z.union([
  tokenResponseSchema.extend({ otpRequired: z.literal(false) }),
  z.object({
    otpRequired: z.literal(true),
    challengeId: z.uuid(),
    expiresIn: z.number().int(),
    demoCode: z.string().optional(),
  }),
]);

export const meResponseSchema = z.object({
  user: userSummarySchema,
  position: positionSummarySchema,
  positions: z.array(positionSummarySchema),
  /** capability → rule (own, inst, dist, …) for the active position's role */
  capabilities: z.record(z.string(), z.string()),
  demo: z.boolean(),
  /** Web console session rules: sign out after this many minutes without activity (`auth.web_idle_minutes`). */
  session: z.object({ idleMinutes: z.number().positive() }).optional(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;
