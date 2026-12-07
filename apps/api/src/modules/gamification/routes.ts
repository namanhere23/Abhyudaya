import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  boardParams,
  boardQuery,
  boardView,
  definitionsView,
  insightsView,
  meResult,
  profileView,
  runResult,
  seenResult,
  subjectParams,
} from './schemas';

const security = [{ bearer: [] }];

/** Gamification (GAM): profiles, badges, records, streaks, insights and fair leaderboards. */
export async function gamificationRoutes(app: FastifyInstance) {
  const { gamificationRunner, gamificationProfiles, leaderboards } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['gamification'];

  r.post('/gamification/run', {
    schema: {
      tags,
      summary: 'Run records, badges, streaks and XP now',
      response: { 200: runResult },
      security,
    },
    config: { permission: 'analytics.run', audit: { object: 'award', action: 'gamification.run' } },
    handler: async () => gamificationRunner.run(new Date(), { notify: true }),
  });

  r.get('/gamification/me', {
    schema: {
      tags,
      summary: 'The athlete or coach record of the signed-in user',
      response: { 200: meResult },
      security,
    },
    config: { permission: 'gamification.view' },
    handler: async (req) => gamificationProfiles.me(req.user!),
  });

  r.get('/gamification/:type/:id', {
    schema: {
      tags,
      summary: 'Level, XP, badge cabinet, streaks and personal records',
      params: subjectParams,
      response: { 200: profileView },
      security,
    },
    config: { permission: 'gamification.view' },
    handler: async (req) => gamificationProfiles.profile(req.user!, req.params.type, req.params.id),
  });

  r.post('/gamification/:type/:id/seen', {
    schema: {
      tags,
      summary: 'Mark own new badges as seen',
      params: subjectParams,
      response: { 200: seenResult },
      security,
    },
    config: { permission: 'gamification.view', audit: false },
    handler: async (req) => gamificationProfiles.markSeen(req.user!, req.params.type, req.params.id),
  });

  r.get('/gamification/athletes/:id/insights', {
    schema: {
      tags,
      summary: 'Distance to records and standing within the age category (P16-T04)',
      params: z.object({ id: z.uuid() }),
      response: { 200: insightsView },
      security,
    },
    config: { permission: 'gamification.view' },
    handler: async (req) => gamificationProfiles.insights(req.user!, req.params.id),
  });

  r.get('/leaderboards', {
    schema: { tags, summary: 'Leaderboards the user can open', response: { 200: definitionsView }, security },
    config: { permission: 'gamification.view' },
    handler: async (req) => leaderboards.definitions(req.user!),
  });

  r.get('/leaderboards/:code', {
    schema: {
      tags,
      summary: 'One leaderboard within a single sport, age category and sex, with its safeguards',
      params: boardParams,
      querystring: boardQuery,
      response: { 200: boardView },
      security,
    },
    config: { permission: 'gamification.view' },
    handler: async (req) => leaderboards.board(req.user!, req.params.code, req.query),
  });
}
