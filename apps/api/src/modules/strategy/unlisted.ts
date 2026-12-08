import {
  formatDateIST,
  istToday,
  roadmapDates,
  unlistedMeet,
  type ChatContext,
  type ChatReply,
  type Roadmap,
} from '@khel/core';
import { translate, type Lang } from '@khel/i18n';

export function provisionalRoadmap(
  custom: { name: string; date: string },
  target: number,
  personal: boolean,
  lang: Lang,
): Roadmap {
  const L = (k: string, p?: Record<string, string | number>) => translate(lang, 'roadmap.' + k, p);
  return {
    title: L(personal ? 'personalTitle' : 'report'),
    competition: custom.name,
    date: formatDateIST(custom.date),
    target,
    conclusion: L('unlistedGoal', { target }),
    sections: [
      { title: L('opportunities'), text: L('noProgram') },
      { title: L('pairings'), text: L('unlistedCoach') },
      {
        title: L('timeline'),
        text: L('scheduleLead'),
        items: roadmapDates(istToday(), custom.date).map((s) => ({
          title: formatDateIST(s.on) + ' · ' + L(s.key),
          text: L(s.key + 'Text'),
        })),
      },
    ],
  };
}
function suppliedDate(input: string) {
  const date = /\b(\d{4}-\d{2}-\d{2}|\d{2}[-/]\d{2}[-/]\d{4})\b/.exec(input);
  if (!date) return;
  const [a, b, c] = date[0].split(/[-/]/);
  return { literal: date[0], iso: a!.length === 4 ? date[0] : [c, b, a].join('-') };
}
export function unlistedReply(
  message: string,
  context: ChatContext,
  target: number | undefined,
  lang: Lang,
  personal: boolean,
): ChatReply | null {
  const L = (k: string, p?: Record<string, string | number>) => translate(lang, 'roadmap.' + k, p);
  if (message === L('unlistedOption'))
    return { message: L('askName'), context: { target, namingMeet: true }, choices: [] };
  const date = suppliedDate(message);
  let name = context.custom?.name;
  if (!name) {
    const input = (date ? message.replace(date.literal, '') : message)
      .replace(/[\s,?.:!-]+$/u, '')
      .replace(/\s+(?:on|को)$/iu, '')
      .trim();
    const named = /(?:\b(?:at|in) (?:the )?)([^?!.]+)$/iu.exec(input)?.[1];
    name = context.namingMeet ? input : named?.trim();
    if (
      !name ||
      /^(?:my|this|that|our|a|the|which)\b/i.test(name) ||
      (!context.namingMeet &&
        !/meet|games|cup|trophy|championship|tournament|invitational|open|competition|finals|league/i.test(
          name,
        ))
    )
      return null;
  }
  const valid = unlistedMeet.safeParse({ name, date: date?.iso ?? context.custom?.date });
  if (!valid.success || (valid.data.date && valid.data.date < istToday()))
    return {
      message: L('askDate', { meet: name.slice(0, 120) }),
      context: { target, ...(name.length <= 120 ? { custom: { name } } : { namingMeet: true as const }) },
      choices: [],
    };
  const custom = valid.data;
  if (!custom.date)
    return { message: L('askDate', { meet: custom.name }), context: { target, custom }, choices: [] };
  if (!target) return { message: L('askTarget', { meet: custom.name }), context: { custom }, choices: [] };
  const report = provisionalRoadmap({ name: custom.name, date: custom.date }, target, personal, lang);
  return {
    message: L('planLead', { meet: custom.name }),
    context: { custom, target },
    report,
    choices: [{ label: L('switchMeet'), message: L('switchMeet') }],
  };
}
