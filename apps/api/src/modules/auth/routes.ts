import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  meResponseSchema,
  otpRequestResponseSchema,
  otpRequestSchema,
  otpVerifySchema,
  passwordLoginResponseSchema,
  passwordLoginSchema,
  passwordOtpSchema,
  pinSchema,
  refreshSchema,
  switchPositionSchema,
  tokenResponseSchema,
} from '@khel/core';
import { AUTHENTICATED, PUBLIC } from '../../policy/types';

import { planningEnabled } from '../strategy/access';

const tags = ['auth'];
const bodyPhone = (req: FastifyRequest) => {
  const phone = (req.body as { phone?: string } | undefined)?.phone;
  return `otp:${typeof phone === 'string' ? phone.replace(/\D/g, '').slice(-10) : req.ip}`;
};

export async function authRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { auth, policy, config } = app.services;
  const meta = (
    req: FastifyRequest,
    extra: { platform?: 'web' | 'android' | 'ios'; deviceName?: string } = {},
  ) => ({ ip: req.ip, ...extra });

  r.post('/auth/otp/request', {
    schema: {
      tags,
      summary: 'Send a sign-in code by SMS (coaches, athletes, guardians)',
      body: otpRequestSchema,
      response: { 202: otpRequestResponseSchema },
    },
    config: {
      permission: PUBLIC,
      audit: false,
      rateLimit: { max: 5, timeWindow: '15 minutes', keyGenerator: bodyPhone },
    },
    handler: async (req, reply) => reply.code(202).send(await auth.requestOtp(req.body.phone)),
  });

  r.post('/auth/otp/verify', {
    schema: {
      tags,
      summary: 'Sign in with the SMS code',
      body: otpVerifySchema,
      response: { 200: tokenResponseSchema },
    },
    config: {
      permission: PUBLIC,
      audit: false,
      rateLimit: { max: 10, timeWindow: '15 minutes', keyGenerator: bodyPhone },
    },
    handler: async (req) =>
      auth.loginWithOtp(req.body.phone, req.body.code, meta(req, req.body), req.body.positionId),
  });

  r.post('/auth/login', {
    schema: {
      tags,
      summary: 'Official sign-in with password (then OTP when required)',
      body: passwordLoginSchema,
      response: { 200: passwordLoginResponseSchema },
    },
    config: { permission: PUBLIC, audit: false, rateLimit: { max: 10, timeWindow: '15 minutes' } },
    handler: async (req) => auth.loginWithPassword(req.body.login, req.body.password, meta(req, req.body)),
  });

  r.post('/auth/login/otp', {
    schema: {
      tags,
      summary: 'Second step of official sign-in',
      body: passwordOtpSchema,
      response: { 200: tokenResponseSchema },
    },
    config: { permission: PUBLIC, audit: false, rateLimit: { max: 10, timeWindow: '15 minutes' } },
    handler: async (req) =>
      auth.completePasswordOtp(req.body.challengeId, req.body.code, meta(req), req.body.positionId),
  });

  r.post('/auth/refresh', {
    schema: {
      tags,
      summary: 'Exchange a refresh token for new tokens (rotating)',
      body: refreshSchema,
      response: { 200: tokenResponseSchema },
    },
    config: { permission: PUBLIC, audit: false },
    handler: async (req) => auth.refresh(req.body.refreshToken, meta(req)),
  });

  r.post('/auth/logout', {
    schema: { tags, summary: 'End this session', body: refreshSchema.partial(), response: { 204: z.null() } },
    config: { permission: PUBLIC, audit: false },
    handler: async (req, reply) => {
      await auth.logout(req.body?.refreshToken, req.user);
      return reply.code(204).send(null);
    },
  });

  r.post('/auth/switch-position', {
    schema: {
      tags,
      summary: 'Act through another of your positions',
      body: switchPositionSchema,
      response: { 200: tokenResponseSchema },
      security: [{ bearer: [] }],
    },
    config: { permission: AUTHENTICATED, audit: false },
    handler: async (req) => auth.switchPosition(req.user!, req.body.positionId, meta(req)),
  });

  r.get('/me', {
    schema: {
      tags,
      summary: 'The signed-in user, active position and capabilities',
      response: { 200: meResponseSchema },
      security: [{ bearer: [] }],
    },
    config: { permission: AUTHENTICATED },
    handler: async (req) => {
      const caps = await policy.capabilitiesFor(req.user!.role);
      if (caps['strategy.plan'] && !await planningEnabled(app.services,req.user!)) {
        delete caps['strategy.plan'];
        delete caps['strategy.review'];
      }
      return {...await auth.me(req.user!,caps),session:{idleMinutes:await config.getNumber('auth.web_idle_minutes')}};
    },
  });

  r.get('/auth/devices', {
    schema: {
      tags,
      summary: 'Devices signed in to this account',
      response: {
        200: z.array(
          z.object({
            id: z.uuid(),
            platform: z.string(),
            name: z.string().nullable(),
            lastSeenAt: z.date().nullable(),
            revokedAt: z.date().nullable(),
            createdAt: z.date(),
          }),
        ),
      },
      security: [{ bearer: [] }],
    },
    config: { permission: AUTHENTICATED },
    handler: async (req) => auth.listDevices(req.user!),
  });

  r.delete('/auth/devices/:id', {
    schema: {
      tags,
      summary: 'Sign a device out (lost phone)',
      params: z.object({ id: z.uuid() }),
      response: { 204: z.null() },
      security: [{ bearer: [] }],
    },
    config: { permission: AUTHENTICATED, audit: { object: 'device', action: 'auth.device_revoked' } },
    handler: async (req, reply) => {
      await auth.revokeDevice(req.user!, req.params.id);
      return reply.code(204).send(null);
    },
  });

  r.put('/auth/pin', {
    schema: {
      tags,
      summary: 'Set the app-lock PIN for this device',
      body: pinSchema,
      response: { 204: z.null() },
      security: [{ bearer: [] }],
    },
    config: { permission: AUTHENTICATED, audit: { object: 'device', action: 'auth.pin_set' } },
    handler: async (req, reply) => {
      await auth.setPin(req.user!, req.body.pin);
      req.auditContext.objectId = req.user!.deviceId ?? undefined;
      return reply.code(204).send(null);
    },
  });

  r.post('/auth/pin/verify', {
    schema: {
      tags,
      summary: 'Check the app-lock PIN',
      body: pinSchema,
      response: { 200: z.object({ valid: z.boolean() }) },
      security: [{ bearer: [] }],
    },
    config: { permission: AUTHENTICATED, audit: false, rateLimit: { max: 10, timeWindow: '15 minutes' } },
    handler: async (req) => ({ valid: await auth.verifyPin(req.user!, req.body.pin) }),
  });

  /* ---------------------- demo personas (DEMO_MODE only) ---------------------- */
  r.get('/auth/demo/personas', {
    schema: {
      tags,
      summary: 'Demo personas (only when DEMO_MODE=true)',
      response: {
        200: z.array(
          z.object({
            positionId: z.uuid(),
            title: z.string(),
            titleHi: z.string().nullable(),
            role: z.string(),
            displayName: z.string(),
            displayNameHi: z.string().nullable(),
          }),
        ),
      },
    },
    config: { permission: PUBLIC },
    handler: async () => auth.demoPersonas(),
  });

  r.post('/auth/demo/login', {
    schema: {
      tags,
      summary: 'Sign in as a demo persona (only when DEMO_MODE=true)',
      body: switchPositionSchema,
      response: { 200: tokenResponseSchema },
    },
    config: { permission: PUBLIC, audit: false },
    handler: async (req) => auth.demoLogin(req.body.positionId, meta(req)),
  });
}
