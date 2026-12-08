import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  chatTurn,
  matchMeets,
  readGoal,
  roadmapFocus,
  unlistedMeet,
  istToday,
  uuidv7,
  type ChatReply,
} from '@khel/core';
import { translate } from '@khel/i18n';
import { NotFoundError } from '../../lib/errors';
import { roadmapCalendar } from '../competition/roadmap-calendar';
import { roadmapPdf } from './roadmap-pdf';
import { provisionalRoadmap, unlistedReply } from './unlisted';
import { makeRoadmap } from './roadmap';

export async function roadmapRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<ZodTypeProvider>(),
    { db, config } = app.services;
  const access = { permission: 'strategy.chat', audit: { object: 'competition_roadmap', sensitive: true } };
  const schema = { tags: ['strategy'], security: [{ bearer: [] }] };
  api.addHook('onRequest', async (_req, reply) => {
    reply.header('cache-control', 'private, no-store');
  });
  api.post('/strategy/chat', {
    config: access,
    schema: { ...schema, body: chatTurn },
    handler: async (req): Promise<ChatReply> => {
      const { message, context, lang } = req.body,
        u = req.user!;
      const L = (k: string, p?: Record<string, string | number>) => translate(lang, 'roadmap.' + k, p);
      const meets = await roadmapCalendar(db);
      const previous = meets.find((m) => m.id === context.competitionId);
      const matches = matchMeets(message, meets);
      const goal = readGoal(message, context.target);
      const personal = u.role === 'athlete' || u.role === 'guardian';
      const target = goal.target ?? context.target ?? (personal ? 1 : undefined);
      const focus = roadmapFocus(message);
      const chooseAnother = /another (meet|competition)|दूसरी प्रतियोगिता/i.test(message);
      const goalFollowup =
        goal.target !== undefined && !/\b(?:at|in|for) (?!it\b|this\b|the same\b)/i.test(message);
      const same =
        focus !== 'plan' ||
        goalFollowup ||
        /\b(?:same|this|that) (?:meet|competition)|इसी|यही/i.test(message);
      const exact = matches.filter((m) =>
        [m.name, m.nameHi].some((n) => n && message.toLowerCase().includes(n.toLowerCase())),
      );
      const meet = chooseAnother
        ? undefined
        : exact.length === 1
          ? exact[0]
          : !matches.length && same
            ? previous
            : undefined;
      const choices = (list: typeof meets) =>
        list.slice(0, 12).map((m) => {
          const name = (lang === 'hi' ? m.nameHi : null) ?? m.name;
          return {
            label: name + ' · ' + m.startOn.split('-').reverse().join('-'),
            message: name,
            competitionId: m.id,
          };
        });
      // Two editions can have the same name. Only accept the explicit calendar selection among matches.
      const selected =
        meet ??
        (!chooseAnother && previous && exact.some((m) => m.id === previous.id) ? previous : undefined);
      if (goal.invalid)
        return {
          message: L('invalid'),
          context: { ...context, target: undefined, competitionId: selected?.id ?? previous?.id },
          choices: [],
        };
      if (
        !selected &&
        !chooseAnother &&
        (!matches.length || context.custom || context.namingMeet || message === L('unlistedOption'))
      ) {
        const provisional = unlistedReply(message, context, target, lang, personal);
        if (provisional) return provisional;
      }
      if (
        !selected &&
        previous &&
        !chooseAnother &&
        !matches.length &&
        !/\b(?:meet|competition|games|cup|championship|invitational|trophy|at)\b|प्रतियोगिता|कप/i.test(message)
      ) {
        return {
          message: L('unsupported'),
          context,
          choices: ['followCoaches', 'followSchedule', 'followEvidence', 'switchMeet'].map((k) => ({
            label: L(k),
            message: L(k),
          })),
        };
      }
      if (!selected)
        return {
          message: L(meets.length ? 'askMeet' : 'noMeet'),
          context: { target },
          choices: [
            ...choices(chooseAnother || !matches.length ? meets : matches),
            { label: L('unlistedOption'), message: L('unlistedOption') },
          ],
        };
      if (!target)
        return {
          message: L('askTarget', { meet: selected.name }),
          context: { competitionId: selected.id },
          choices: [5, 10].map((n) => ({ label: L('choice', { n }), message: L('choice', { n }) })),
        };
      const report = await makeRoadmap(app.services, u, selected, target, lang, focus);
      req.auditContext = { objectId: selected.id };
      return {
        context: { competitionId: selected.id, target },
        message: L(
          focus === 'coaches'
            ? 'coachLead'
            : focus === 'schedule'
              ? 'scheduleLead'
              : focus === 'evidence'
                ? 'evidenceLead'
                : 'planLead',
          { meet: report.competition },
        ),
        report,
        choices: ['followCoaches', 'followSchedule', 'followEvidence', 'switchMeet'].map((k) => ({
          label: L(k),
          message: L(k),
        })),
      };
    },
  });
  api.post('/strategy/chat/unlisted-pdf', {
    config: { ...access, audit: { object: 'competition_roadmap_export', sensitive: true } },
    schema: {
      ...schema,
      body: z
        .object({
          custom: unlistedMeet.extend({ date: z.iso.date().refine((d) => d >= istToday()) }),
          target: z.number().int().min(1).max(1000),
          lang: z.enum(['en', 'hi']),
        })
        .strict(),
    },
    handler: async (req, reply) => {
      const { custom, target, lang } = req.body,
        u = req.user!,
        id = uuidv7();
      req.auditContext = { objectId: id };
      return reply
        .type('application/pdf')
        .header('content-disposition', 'attachment; filename="competition-roadmap.pdf"')
        .send(
          await roadmapPdf(
            provisionalRoadmap(custom, target, u.role === 'athlete' || u.role === 'guardian', lang),
            u,
            id,
            lang,
          ),
        );
    },
  });
  api.get('/strategy/chat/pdf', {
    config: { ...access, audit: { object: 'competition_roadmap_export', sensitive: true } },
    schema: {
      ...schema,
      querystring: z
        .object({
          competitionId: z.uuid(),
          target: z.coerce.number().int().min(1).max(1000),
          lang: z.enum(['en', 'hi']).default('en'),
          focus: z.enum(['plan', 'schedule', 'evidence', 'coaches']).default('plan'),
        })
        .strict(),
    },
    handler: async (req, reply) => {
      const { competitionId, target, lang, focus } = req.query,
        u = req.user!;
      const meet = (await roadmapCalendar(db)).find((m) => m.id === competitionId);
      if (!meet) throw new NotFoundError('Upcoming competition');
      const own = u.role === 'athlete' || u.role === 'guardian';
      const grants = await app.services.policy.capabilitiesFor(u.role);
      const teamExport = !!grants['data.export'] && grants['data.export'] === grants['strategy.chat'];
      let report = await makeRoadmap(app.services, u, meet, target, lang, focus, !own && !teamExport);
      if (!own && teamExport) {
        const limits = await config.get<{ approvalRows: number; maxRows: number }>('exports.settings');
        const count =
          report.sections.find((s) => s.title === translate(lang, 'roadmap.pairings'))?.items?.length ?? 0;
        if (count > limits.maxRows || (count > limits.approvalRows && !grants['exports.approve']))
          report = await makeRoadmap(app.services, u, meet, target, lang, focus, true);
      }
      req.auditContext = { objectId: competitionId };
      return reply
        .type('application/pdf')
        .header('content-disposition', 'attachment; filename="competition-roadmap.pdf"')
        .send(await roadmapPdf(report, u, competitionId, lang));
    },
  });
}
