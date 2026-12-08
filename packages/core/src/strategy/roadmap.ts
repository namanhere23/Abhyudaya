import { z } from 'zod';
import { addDays, isoDate } from '../time';

export const unlistedMeet = z
  .object({ name: z.string().trim().min(2).max(120), date: z.iso.date().optional() })
  .strict();
export const chatContext = z
  .object({
    competitionId: z.uuid().optional(),
    custom: unlistedMeet.optional(),
    namingMeet: z.literal(true).optional(),
    target: z.number().int().min(1).max(1000).optional(),
  })
  .strict();
export const chatTurn = z
  .object({
    message: z.string().trim().min(1).max(1200),
    context: chatContext.default({}),
    lang: z.enum(['en', 'hi']).default('en'),
  })
  .strict();
export type ChatContext = z.infer<typeof chatContext>;
export type ChatTurn = z.input<typeof chatTurn>;
export type RoadmapFocus = 'plan' | 'coaches' | 'schedule' | 'evidence';
export interface RoadmapSection {
  title: string;
  text?: string;
  items?: { title: string; text: string }[];
}
export interface Roadmap {
  title: string;
  competition: string;
  date: string;
  target: number;
  conclusion: string;
  sections: RoadmapSection[];
}
export interface ChatReply {
  message: string;
  context: ChatContext;
  choices: { label: string; message: string; competitionId?: string }[];
  report?: Roadmap;
}
const numbers: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पाँच: 5,
  पांच: 5,
  छह: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
};
/** Allocate event targets within the organizer's quotas. Give evidence-backed entries priority,
 * then distribute remaining places evenly in program order. */
export function distributeMedalGoal<T extends { cap: number; registered: number; verified: number }>(
  target: number,
  categories: T[],
) {
  const groups = categories.map((g) => ({ ...g, aim: 0 }));
  let remaining = target;
  for (const capacity of ['verified', 'registered', 'cap'] as const) {
    const max = Math.max(0, ...groups.map((g) => g.cap));
    for (let round = 0; round < max && remaining > 0; round++) {
      for (const g of groups) {
        if (remaining && g.aim === round && round < Math.min(g.cap, g[capacity])) {
          g.aim++;
          remaining--;
        }
      }
    }
  }
  return groups;
}
export function readGoal(input: string, previous?: number) {
  const text = input
    .toLowerCase()
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406))
    .split(/(\s+|[?!,.])/u)
    .map((s) => (Object.hasOwn(numbers, s) ? numbers[s] : s))
    .join('')
    .trim();
  const explicit = [...text.matchAll(/(-?\d+(?:[.,]\d+)?)\s*(?:medals?\b|पदक)/gu)];
  const change =
    /^(?:\s*(?:make (?:that|it)|what about|aim for|target|try|let.s try|लक्ष्य)\s*)?(\d+)\s*[?!.]?$/u.exec(
      text,
    );
  const edit =
    /(?:change (?:the )?(?:goal|target|it) to|target of|aim for|what if we (?:aim for|target)|how about|लक्ष्य बढ़ाकर)\s+(\d+)\b/iu.exec(
      text,
    );
  const delta =
    /(?:\b(add|increase by|subtract|reduce by|drop)\s+(\d+)|\b(\d+)\s+(more|fewer|less)\s+medals?)/iu.exec(
      text,
    );
  let target = explicit.length
    ? Number(explicit[0]![1])
    : change
      ? Number(change[1])
      : edit
        ? Number(edit[1])
        : undefined;
  if (delta && previous !== undefined) {
    const subtract = /subtract|reduce|drop|fewer|less/i.test(delta[1] ?? delta[4]!);
    target = previous + (subtract ? -1 : 1) * Number(delta[2] ?? delta[3]);
  }
  const invalid =
    (delta !== null && previous === undefined) ||
    explicit.length > 1 ||
    /\d\s*(?:or|या|to|–|-)\s*\d+\s*(?:medals?|पदक)/u.test(text) ||
    (target !== undefined && (!Number.isInteger(target) || target < 1 || target > 1000));
  return { target, invalid };
}
export function roadmapFocus(input: string): RoadmapFocus {
  if (
    /coach|pair|with whom|under whom|किसके साथ|प्रशिक्षक|कोच/i.test(input) &&
    !/how can my|मेरी टीम कैसे/i.test(input)
  )
    return 'coaches';
  if (
    /schedule|when|what.*(?:next|first)|preparation steps|what.*practice|training plan|next week|timeline|कब|समय|कार्यक्रम|आगे क्या/i.test(
      input,
    )
  )
    return 'schedule';
  if (/gap|evidence|why|result|benchmark|कमी|अंतर|नतीज|परिणाम/i.test(input)) return 'evidence';
  return 'plan';
}
export interface MeetChoice {
  id: string;
  name: string;
  nameHi: string | null;
}
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
export function matchMeets<T extends MeetChoice>(input: string, meets: T[]) {
  const query = ' ' + normalize(input) + ' ';
  const exact = meets.filter((m) =>
    [m.name, m.nameHi].some((n) => n && query.includes(' ' + normalize(n) + ' ')),
  );
  if (exact.length) return exact;
  const ignored = new Set([
    'my',
    'district',
    'meet',
    'competition',
    'championship',
    'state',
    'the',
    'in',
    'this',
    'at',
    'win',
    'medals',
    'how',
    'can',
    'जिला',
    'प्रतियोगिता',
    'में',
    'पदक',
  ]);
  const words = new Set(
    query
      .trim()
      .split(' ')
      .filter((w) => w.length > 2 && !ignored.has(w)),
  );
  const scores = meets.map((meet) => ({
    meet,
    score: Math.max(
      ...[meet.name, meet.nameHi ?? ''].map(
        (n) => [...new Set(normalize(n).split(' '))].filter((w) => words.has(w)).length,
      ),
    ),
  }));
  const best = Math.max(1, ...scores.map((s) => s.score));
  return scores.filter((s) => s.score === best).map((s) => s.meet);
}
// Dates are planning checkpoints within the actual time available.
export function roadmapDates(today: string, meet: string) {
  const days = Math.max(0, Math.round((Date.parse(meet) - Date.parse(today)) / 86400000));
  const checkpoints = [
    { key: 'start', offset: 0 },
    { key: 'practice', offset: Math.floor(days / 3) },
    { key: 'check', offset: Math.floor((days * 2) / 3) },
    { key: 'entry', offset: Math.max(0, days - 1) },
    { key: 'compete', offset: days },
  ];
  return checkpoints
    .filter((s) => days > 0 || s.key === 'compete')
    .map((s) => ({ key: s.key, on: isoDate(addDays(today, s.offset)) }));
}
