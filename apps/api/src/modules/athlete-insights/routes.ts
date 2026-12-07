import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AnalyticsService } from '../analytics/service';
import { GoalsService } from '../goals/service';
import { goalsRoutes } from '../goals/routes';
import { TrainingSummaries } from '../training/summaries';
import { AthleteHistory } from './history';
import { assessmentHistory, dashboard, rangeQuery, trainingHistory } from './schemas';
import { AthleteInsightsService } from './service';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** The athlete dashboard (S5), training and assessment history, and goals with the roadmap. */
export async function athleteInsightsRoutes(app: FastifyInstance) {
  const { db, policy, config, qr } = app.services;
  const analytics = new AnalyticsService(db, policy, config);
  const goals = new GoalsService(db, policy, config, analytics);
  const insights = new AthleteInsightsService(db, policy, config, {
    analytics,
    goals,
    qr,
    training: new TrainingSummaries(db, policy, config),
  });
  const history = new AthleteHistory(db, policy);
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['athlete-insights'];

  r.get('/athletes/:id/dashboard', {
    schema: {
      tags,
      summary: 'The athlete dashboard in one call; blocks the caller may not see are null',
      params: idParams,
      response: { 200: dashboard },
      security,
    },
    config: { permission: 'athletes.view' },
    handler: async (req) => insights.dashboard(req.user!, req.params.id),
  });

  r.get('/athletes/:id/history/training', {
    schema: {
      tags,
      summary: 'Sessions the athlete was marked in, newest first, with attendance, RPE and load',
      params: idParams,
      querystring: rangeQuery.extend({ limit: z.coerce.number().int().min(1).max(500).default(100) }),
      response: { 200: trainingHistory },
      security,
    },
    config: { permission: 'training.view' },
    handler: async (req) => history.training(req.user!, req.params.id, req.query),
  });

  r.get('/athletes/:id/history/assessments', {
    schema: {
      tags,
      summary: 'Every current valid result per test across test days, with percentiles',
      params: idParams,
      querystring: rangeQuery.extend({
        testCode: z
          .string()
          .regex(/^[A-Z0-9_]{2,40}$/)
          .optional(),
      }),
      response: { 200: assessmentHistory },
      security,
    },
    config: { permission: 'results.view' },
    handler: async (req) => history.assessments(req.user!, req.params.id, req.query),
  });

  await app.register(goalsRoutes(goals));
}
