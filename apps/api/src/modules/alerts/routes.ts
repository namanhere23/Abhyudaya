import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  alertRulePatchSchema,
  alertSimulationSchema,
  caseSnoozeSchema,
  caseTransitionSchema,
  interventionInputSchema,
  interventionPatchSchema,
  usefulnessSchema,
} from '@khel/core';
import {
  caseDetail,
  caseQuery,
  caseSaved,
  caseView,
  evaluateSummary,
  ruleView,
  simulationView,
} from './schemas';
import { WhatWorksService } from './what-works';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });
const typeParams = z.object({ type: z.string().min(1).max(60) });

/** Alert rules, the case inbox and workflow, interventions, usefulness and simulation (ALR). */
export async function alertRoutes(app: FastifyInstance) {
  const { db, alerts, cases } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['alerts'];
  const whatWorks = new WhatWorksService(db, cases, app.services.config);

  r.get('/alerts/what-works', {
    schema: {
      tags,
      summary: 'Descriptive outcomes of interventions on resolved cases, by type, sport and age category',
      querystring: z.object({ sport: z.string().max(40).optional(), ageBand: z.string().max(10).optional() }),
      response: {
        200: z.object({
          minCases: z.number(),
          lookbackDays: z.number(),
          cells: z.array(
            z.object({
              typeCode: z.string(),
              sport: z.string(),
              ageBand: z.string(),
              cases: z.number(),
              improvedShare: z.number().nullable(),
              medianDays: z.number().nullable(),
              suppressed: z.boolean(),
            }),
          ),
        }),
      },
      security,
    },
    config: { permission: 'cases.manage' },
    handler: async (req) => whatWorks.summary(req.user!, req.query),
  });

  /* --------------------------------- inbox --------------------------------- */
  r.get('/cases', {
    schema: {
      tags,
      summary: 'Cases in scope; open ones soonest deadline first',
      querystring: caseQuery,
      response: { 200: z.array(caseView) },
      security,
    },
    config: { permission: 'cases.manage' },
    handler: async (req) => cases.list(req.user!, req.query),
  });

  r.get('/cases/:id', {
    schema: {
      tags,
      summary: 'A case with why it was raised, its evidence, timeline and interventions',
      params: idParams,
      response: { 200: caseDetail },
      security,
    },
    config: { permission: 'cases.manage' },
    handler: async (req) => cases.get(req.user!, req.params.id),
  });

  r.post('/cases/:id/transition', {
    schema: {
      tags,
      summary: 'Move a case along its workflow',
      params: idParams,
      body: caseTransitionSchema,
      response: { 200: caseSaved },
      security,
    },
    config: { permission: 'cases.manage', audit: { object: 'case', action: 'case.transition' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return db.transaction((tx) => cases.transition(req.user!, req.params.id, req.body, tx));
    },
  });

  r.post('/cases/:id/snooze', {
    schema: {
      tags,
      summary: 'Snooze a case with a reason (at most the configured number of days)',
      params: idParams,
      body: caseSnoozeSchema,
      response: { 200: caseSaved },
      security,
    },
    config: { permission: 'cases.manage', audit: { object: 'case', action: 'case.snooze' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return db.transaction((tx) => cases.snooze(req.user!, req.params.id, req.body, tx));
    },
  });

  r.post('/cases/:id/interventions', {
    schema: {
      tags,
      summary: 'Plan an intervention',
      params: idParams,
      body: interventionInputSchema,
      response: { 201: z.object({ id: z.uuid() }) },
      security,
    },
    config: { permission: 'cases.manage', audit: { object: 'intervention' } },
    handler: async (req, reply) => {
      const out = await db.transaction((tx) => cases.addIntervention(req.user!, req.params.id, req.body, tx));
      req.auditContext.objectId = out.id;
      return reply.code(201).send(out);
    },
  });

  r.patch('/interventions/:id', {
    schema: {
      tags,
      summary: 'Update an intervention (done, cancelled, follow-up result)',
      params: idParams,
      body: interventionPatchSchema,
      response: {
        200: z.object({
          id: z.uuid(),
          status: z.enum(['planned', 'done', 'cancelled']),
          version: z.number(),
        }),
      },
      security,
    },
    config: { permission: 'cases.manage', audit: { object: 'intervention' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return db.transaction((tx) => cases.updateIntervention(req.user!, req.params.id, req.body, tx));
    },
  });

  r.post('/cases/:id/usefulness', {
    schema: {
      tags,
      summary: 'Rate whether the alert was useful',
      params: idParams,
      body: usefulnessSchema,
      response: { 200: z.object({ id: z.uuid(), usefulness: z.enum(['useful', 'not_useful']) }) },
      security,
    },
    config: { permission: 'cases.manage', audit: { object: 'case', action: 'case.rated' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return db.transaction((tx) => cases.rate(req.user!, req.params.id, req.body, tx));
    },
  });

  /* --------------------------------- rules --------------------------------- */
  r.get('/alert-rules', {
    schema: {
      tags,
      summary: 'Alert rules with usefulness and precision per type',
      response: { 200: z.array(ruleView) },
      security,
    },
    config: { permission: 'config.manage' },
    handler: async () => {
      const precision = new Map((await alerts.precision()).map((p) => [p.type, p]));
      return (await alerts.rules()).map((rule) => {
        const p = precision.get(rule.type);
        return {
          ...rule,
          precision: p?.precision ?? null,
          useful: p?.useful ?? 0,
          notUseful: p?.notUseful ?? 0,
          open: p?.open ?? 0,
          closed: p?.closed ?? 0,
        };
      });
    },
  });

  r.patch('/alert-rules/:type', {
    schema: {
      tags,
      summary: 'Change a rule; its version goes up so alerts record which version raised them',
      params: typeParams,
      body: alertRulePatchSchema,
      response: { 200: ruleView.pick({ id: true, type: true, version: true }) },
      security,
    },
    config: { permission: 'config.manage', audit: { object: 'alert_rule' } },
    handler: async (req) => {
      const out = await db.transaction((tx) => alerts.updateRule(req.params.type, req.body, tx));
      req.auditContext.objectId = out.id;
      return out;
    },
  });

  r.post('/alert-rules/:type/simulate', {
    schema: {
      tags,
      summary: 'How many alerts the last quarter would have raised with other thresholds',
      params: typeParams,
      body: alertSimulationSchema,
      response: { 200: simulationView },
      security,
    },
    config: { permission: 'config.manage', audit: false },
    handler: async (req) => alerts.simulate(req.params.type, req.body.params),
  });

  r.post('/alerts/evaluate', {
    schema: {
      tags,
      summary: 'Run every enabled rule now (normally after the nightly analytics run)',
      response: { 200: evaluateSummary },
      security,
    },
    config: { permission: 'analytics.run', audit: { object: 'alerts', action: 'alerts.evaluate' } },
    handler: async () => alerts.evaluate(),
  });
}
