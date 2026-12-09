import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import {
  analyseStrategy,
  distributeMedalGoal,
  formatDateIST,
  istToday,
  roadmapDates,
  strategyObjective,
  type Roadmap,
  type RoadmapFocus,
  type RoadmapSection,
} from '@khel/core';
import { translate, type Lang } from '@khel/i18n';
import type { AuthUser } from '../../policy/types';
import { roadmapRoster } from '../registry/roadmap-roster';
import { wearableFollowups } from '../wearables/planning';
import { planningMarks, planningSubject } from '../competition/strategy-reads';
import type { RoadmapMeet } from '../competition/roadmap-calendar';

type Services = FastifyInstance['services'];
export async function makeRoadmap(
  services: Services,
  user: AuthUser,
  meet: RoadmapMeet,
  target: number,
  lang: Lang,
  focus: RoadmapFocus,
  summaryOnly = false,
): Promise<Roadmap> {
  const { db, policy, config, env } = services;
  const L = (k: string, p?: Record<string, string | number>) => translate(lang, 'roadmap.' + k, p);
  const personal = user.role === 'athlete' || user.role === 'guardian';
  const caps = await policy.capabilitiesFor(user.role);
  const team = !!(
    caps['strategy.plan'] &&
    caps['athletes.view'] &&
    caps['results.view'] &&
    caps['competitions.view']
  );
  const detail = personal ? !!(caps['portal.view'] && caps['athletes.view']) : team;
  const programs = await config.get<Record<string, unknown>>('strategy.meet_programs');
  const spec = programs?.[meet.id];
  const parsed = strategyObjective.safeParse(
    typeof spec === 'object' && spec
      ? { ...spec, competitionId: meet.id, target, preparationSlots: 0 }
      : null,
  );
  const events = await db.select().from(s.sportEvents).where(eq(s.sportEvents.sportId, meet.sportId));
  const eventById = new Map(events.map((e) => [e.id, e]));
  const objective =
    parsed.success &&
    !meet.headToHead &&
    meet.measured !== 'team' &&
    parsed.data.categories.every((c) => {
      const e = eventById.get(c.eventId);
      return (
        e &&
        e.unit !== 'rank' &&
        !['team', 'relay', 'bouts'].includes(e.disciplineGroup ?? '') &&
        meet.ageCategories.includes(c.ageCategory)
      );
    })
      ? parsed.data
      : undefined;
  const roster = detail ? await roadmapRoster(db, policy, user, meet.sportId, personal) : [];
  const people = roster.map((r) => ({
    ...r,
    code: planningSubject(env.JWT_SECRET, user.positionId, meet.id, r.id),
  }));
  const marks =
    objective && detail
      ? await planningMarks(
          db,
          policy,
          user,
          objective,
          meet,
          env.JWT_SECRET,
          istToday(),
          true,
          personal ? 'personal' : 'team',
        )
      : [];
  const visibleCodes = new Set(people.map((p) => p.code));
  const analysis = objective
    ? analyseStrategy(
        objective,
        marks.filter((m) => visibleCodes.has(m.subject)),
      )
    : null;
  const eligibleGroups = (analysis?.categories ?? [])
    .map(({ category: c, categoryBound, rows }) => {
      const event = eventById.get(c.eventId)!;
      const members = people.filter(
        (r) => !r.classification && r.sex === c.sex && r.born >= c.bornFrom && r.born <= c.bornThrough,
      );
      const cap = personal ? Math.min(categoryBound, members.length) : categoryBound;
      return {
        event,
        c,
        members,
        rows,
        cap,
        verified: rows.length,
        registered: members.length,
        title: L('group', {
          event: lang === 'hi' ? event.nameHi : event.name,
          age: c.ageCategory,
          sex: L(c.sex),
        }),
      };
    })
    .filter((g) => !personal || g.members.length > 0);
  const groups = distributeMedalGoal(target, eligibleGroups);
  const bound =
    objective?.programComplete && (!personal || groups.length) ? groups.reduce((n, g) => n + g.cap, 0) : null;
  const conclusion =
    bound === null
      ? L('unknown', { target })
      : bound < target
        ? L('over', { target, bound, gap: target - bound })
        : L('within', { target, bound });
  const covered = groups.reduce((n, g) => n + Math.min(g.aim, g.rows.length), 0),
    proposed = groups.reduce((sum, g) => sum + g.aim, 0);
  const evidence: RoadmapSection = {
    title: L('opportunities'),
    text: !groups.length
      ? L(personal && objective ? 'noMatch' : 'noProgram')
      : detail
        ? L(covered < proposed ? 'limited' : 'adequate', { available: covered, missing: proposed - covered })
        : undefined,
    items: groups.map((g) => ({
      title: g.title,
      text: [
        L('category', { max: g.cap, aim: g.aim, source: g.c.source }),
        detail ? L('coverage', { verified: g.rows.length, registered: g.members.length }) : '',
        detail && g.aim > g.members.length ? L('needEntries', { need: g.aim - g.members.length }) : '',
      ]
        .filter(Boolean)
        .join(' '),
    })),
  };
  const pairItems: NonNullable<RoadmapSection['items']> = [];
  function pair(person: (typeof people)[number], event: string, action: string) {
    const showName = personal || user.role === 'coach';
    const name = showName
      ? ((lang === 'hi' ? person.nameHi : null) ?? person.name)
      : L('candidate', { code: person.code });
    const coach = (lang === 'hi' ? person.coachHi : null) ?? person.coach;
    pairItems.push({
      title: L('specific', { athlete: name, event }),
      text: [coach ? L('assigned', { coach }) : L('unassigned'), action].join(' '),
    });
  }
  if (!summaryOnly && detail) {
    for (const g of groups) {
      const markByCode = new Map(g.rows.map((r) => [r.subject, r]));
      const byCode = new Map(g.members.map((p) => [p.code, p]));
      const ordered = [
        ...g.rows.map((r) => byCode.get(r.subject)).filter((p) => !!p),
        ...g.members.filter((p) => !markByCode.has(p.code)),
      ];
      for (const p of ordered.slice(0, g.aim)) {
        const r = markByCode.get(p.code);
        const action = r
          ? L('mark', { date: formatDateIST(r.observedOn), value: r.value, unit: r.unit }) +
            ' ' +
            L(r.shortfall === null ? 'noRef' : r.shortfall > 0 ? 'gap' : 'met', {
              reference: g.c.reference ?? '',
              gap: r.shortfall ?? '',
              unit: r.unit,
            })
          : L('noMark');
        pair(p, g.title, action);
      }
    }
    if (!objective && personal)
      for (const p of people) pair(p, lang === 'hi' ? (meet.nameHi ?? meet.name) : meet.name, L('noMark'));
  }
  const pairings = {
    title: L('pairings'),
    text: summaryOnly ? L('privacyPdf') : pairItems.length ? L('coachLead') : L('missingRoster'),
    items: pairItems,
  };
  const sprint = groups.some((g) => g.aim && g.event.disciplineGroup === 'sprints');
  const timeline = {
    title: L('timeline'),
    text: L('scheduleLead'),
    items: roadmapDates(istToday(), meet.startOn).map((s) => ({
      title: formatDateIST(s.on) + ' · ' + L(s.key),
      text: L(
        s.key === 'practice' && sprint
          ? 'sprintPractice'
          : s.key === 'practice' && meet.headToHead
            ? 'bracketPractice'
            : s.key + 'Text',
      ),
    })),
  };
  const scope: RoadmapSection = {
    title: L('scope'),
    text:
      L(
        personal
          ? 'personalScope'
          : !detail
            ? 'generalScope'
            : user.role === 'coach'
              ? 'coachScope'
              : 'teamScope',
      ) +
      ' ' +
      L('noOdds'),
  };
  const sections: RoadmapSection[] =
    focus === 'schedule'
      ? [timeline, evidence, pairings, scope]
      : focus === 'coaches'
        ? [pairings, evidence, timeline, scope]
        : [evidence, pairings, timeline, scope];
  if (!summaryOnly && detail && await wearableFollowups(services, user, people.map(p => p.id))) {
    sections.push({ title: translate(lang, 'wearable.review'), text: translate(lang, 'wearable.reviewText') });
  }
  return {
    title: L(personal ? 'personalTitle' : 'report'),
    competition: (lang === 'hi' ? meet.nameHi : null) ?? meet.name,
    date: formatDateIST(meet.startOn),
    target,
    conclusion,
    sections,
  };
}
