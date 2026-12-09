import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  MATCH_BODY_LIMIT,
  insightsInput,
  matchCreateInput,
  matchDetailView,
  matchInsightsResponse,
  matchSetupView,
  matchSummaryView,
  participantsInput,
} from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Match analysis from one fixed camera (P25): setup, analyse, review, relabel, confirm, insights, delete. */
export async function matchRoutes(app: FastifyInstance) {
  const { matches } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['match'];

  r.get('/match/setup', {
    schema: {
      tags,
      summary: 'Courts, detection models and thresholds the browser needs to analyse a match video',
      response: { 200: matchSetupView },
      security,
    },
    config: { permission: 'video.capture|video.view' },
    handler: async () => matches.setup(),
  });

  r.get('/match-analyses', {
    schema: {
      tags,
      summary: 'Match analyses the caller made, and confirmed ones that link an athlete in their scope',
      response: { 200: z.array(matchSummaryView) },
      security,
    },
    config: { permission: 'video.capture|video.view' },
    handler: async (req) => matches.list(req.user!),
  });

  r.post('/match-analyses', {
    schema: {
      tags,
      summary:
        'Analyse a match from what the browser observed (the video stays on the device); linking a player to an athlete needs scope and video consent',
      body: matchCreateInput,
      response: { 201: matchDetailView },
      security,
    },
    bodyLimit: MATCH_BODY_LIMIT,
    config: { permission: 'video.capture', audit: { object: 'match', action: 'match.analyse' } },
    handler: async (req, reply) => {
      const view = await matches.create(req.user!, req.body);
      req.auditContext = { objectId: view.id };
      return reply.code(201).send(view);
    },
  });

  r.get('/match-analyses/:id', {
    schema: {
      tags,
      summary: 'One match analysis',
      params: idParams,
      response: { 200: matchDetailView },
      security,
    },
    config: {
      permission: 'video.capture|video.view',
      audit: { object: 'match', action: 'match.view', sensitive: true },
    },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return matches.detail(req.user!, req.params.id);
    },
  });

  r.put('/match-analyses/:id/participants', {
    schema: {
      tags,
      summary: 'Link players to athletes and set handedness, then recompute (drafts only)',
      params: idParams,
      body: participantsInput,
      response: { 200: matchDetailView },
      security,
    },
    config: { permission: 'video.capture', audit: { object: 'match', action: 'match.relabel' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return matches.relabel(req.user!, req.params.id, req.body.participants);
    },
  });

  r.post('/match-analyses/:id/confirm', {
    schema: {
      tags,
      summary: 'Confirm a reviewed analysis; it then becomes visible within linked athletes’ scope',
      params: idParams,
      response: { 200: matchDetailView },
      security,
    },
    config: { permission: 'video.capture', audit: { object: 'match', action: 'match.confirm' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return matches.confirm(req.user!, req.params.id);
    },
  });

  r.post('/match-analyses/:id/insights', {
    schema: {
      tags,
      summary: 'AI coaching text from the measured facts, without names (503 when the AI is unavailable)',
      params: idParams,
      body: insightsInput,
      response: { 200: matchInsightsResponse },
      security,
    },
    config: {
      permission: 'video.capture|video.view',
      audit: { object: 'match', action: 'match.insights', sensitive: true },
    },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id };
      reply.header('cache-control', 'no-store');
      return matches.insights(req.user!, req.params.id, req.body.lang);
    },
  });

  r.delete('/match-analyses/:id', {
    schema: {
      tags,
      summary: 'Delete a match analysis',
      params: idParams,
      response: { 204: z.null() },
      security,
    },
    config: { permission: 'video.capture', audit: { object: 'match', action: 'match.delete' } },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id };
      await matches.remove(req.user!, req.params.id);
      return reply.code(204).send(null);
    },
  });
}
