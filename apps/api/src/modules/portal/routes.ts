import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AnalyticsService } from '../analytics/service';
import { AthleteInsightsService } from '../athlete-insights/service';
import { GoalsService } from '../goals/service';
import { TrainingSummaries } from '../training/summaries';
import { portalAthlete, portalView, portalWithdraw } from './schemas';
import { PortalService } from './service';

const tags = ['portal'];
const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** The athlete and guardian portal (FR-ATH-01…03): one view per athlete, for the web and the phone. */
export async function portalRoutes(app: FastifyInstance) {
  const { db, policy, config, qr, consent, notifications, gamificationProfiles, narratives } = app.services;
  const analytics = new AnalyticsService(db, policy, config);
  const goals = new GoalsService(db, policy, config, analytics);
  const insights = new AthleteInsightsService(db, policy, config, {
    analytics,
    goals,
    qr,
    training: new TrainingSummaries(db, policy, config),
  });
  const portal = new PortalService(db, policy, config, {
    insights,
    goals,
    gamification: gamificationProfiles,
    narratives,
    consent,
    notifications,
  });
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/portal/athletes', {
    schema: {
      tags,
      summary: 'The athletes you may open in the portal: yourself, or your linked children',
      response: { 200: z.array(portalAthlete) },
      security,
    },
    config: { permission: 'portal.view' },
    handler: async (req) => portal.mine(req.user!),
  });

  r.get('/portal/athletes/:id', {
    schema: {
      tags,
      summary: 'Status, metrics, goals, upcoming tests and competitions, reviewed summary and achievements',
      params: idParams,
      response: { 200: portalView },
      security,
    },
    config: { permission: 'portal.view' },
    handler: async (req) => portal.view(req.user!, req.params.id),
  });

  r.post('/portal/athletes/:id/consents/withdraw', {
    schema: {
      tags,
      summary: 'Withdraw consent purposes; takes effect at once and a confirmation is sent',
      params: idParams,
      body: portalWithdraw,
      response: { 200: z.object({ purposes: z.array(z.string()) }) },
      security,
    },
    config: { permission: 'consent.manage', audit: { object: 'athlete', action: 'consent.withdraw' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      req.auditContext.details = { purposes: req.body.purposes, via: 'portal' };
      return portal.withdraw(req.user!, req.params.id, req.body.purposes);
    },
  });
}
