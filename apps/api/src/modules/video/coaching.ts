import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { schema as s, type Db } from '@khel/db';
import type { Env } from '../../env';
import { AppError, NotFoundError, RuleViolationError } from '../../lib/errors';

const sentence = z.string().trim().min(1).max(650);
export const coachingView = z.object({
  observation: sentence,
  nextSet: sentence,
  exercise: sentence.nullable(),
});
const rep = z.object({
  status: z.enum(['valid', 'partial', 'too_fast']),
  minAngle: z.number().min(0).max(180).optional(),
  durationMs: z.number().positive().optional(),
});
const criteria = z.object({ low: z.number(), high: z.number(), minRepMs: z.number() });

// Zod strips other fields. Only measurements and detector verdicts enter the prompt.
export function coachingFacts(outputs: Record<string, unknown>) {
  const parsed = z.array(rep).min(1).safeParse(outputs.reps);
  if (!parsed.success) return null;
  const reps = parsed.data;
  const thresholds = criteria.safeParse(outputs.criteria);
  return {
    attempted: reps.length,
    accepted: reps.filter((r) => r.status === 'valid').length,
    partial: reps.filter((r) => r.status === 'partial').length,
    tooFast: reps.filter((r) => r.status === 'too_fast').length,
    criteria: thresholds.success ? thresholds.data : null,
    // Bound prompt size for long recordings. Counts above always cover the entire set.
    firstReps: reps.slice(0, 20),
    lastReps: reps.length > 20 ? reps.slice(Math.max(20, reps.length - 5)) : [],
  };
}

type Facts = NonNullable<ReturnType<typeof coachingFacts>>;
type Advice = z.infer<typeof coachingView>;
type Language = 'hi' | 'en';
type Config = Pick<Env, 'META_API_KEY' | 'META_COACHING_MODEL'>;
const unavailable = () => new AppError(503, 'coaching_unavailable', 'Coaching is temporarily unavailable');

export async function generateCoaching(
  config: Config,
  lang: Language,
  current: Facts,
  previous: Facts | null,
) {
  if (!config.META_API_KEY) throw unavailable();
  const instruction = [
    'Coach this athlete on push-ups using only the supplied measurements. Give one brief observation,',
    'one achievable action for the next set, and optionally one supporting exercise with a reason.',
    'When available, cite one concrete depth or timing observation in plain language; milliseconds are converted to seconds.',
    'For a clean set, give a repeatable target and a condition for trying one more rep in a future set.',
    'For a mixed set, prioritize the recorded issue and explain a cue or easier variation to practice it.',
    'Partial means insufficient depth. Too fast may be a tracking error. Missing data is unknown.',
    'Elbow angle and time do not establish back, hip, wrist or shoulder alignment, fatigue or injury.',
    'Only compare sets when previous data exists. Qualify progress if criteria differ or are unknown.',
    'Do not invent measurements. Use plain ' + (lang === 'hi' ? 'Hindi in Devanagari' : 'English') + '.',
    'Return only JSON: {"observation":"...", "nextSet":"...", "exercise":null}. Exercise may be a string.',
  ].join(' ');
  try {
    const response = await fetch('https://api.meta.ai/v1/chat/completions', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + config.META_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.META_COACHING_MODEL,
        messages: [
          { role: 'developer', content: instruction },
          { role: 'user', content: JSON.stringify({ current, previous }) },
        ],
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw unavailable();
    const body = z
      .object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })) })
      .parse(await response.json());
    return coachingView.parse(JSON.parse(body.choices[0]!.message.content));
  } catch {
    throw unavailable();
  }
}

export class PushUpCoach {
  private readonly pending = new Map<string, Promise<Advice>>();
  constructor(
    private readonly db: Db,
    private readonly config: Config,
  ) {}

  async read(video: typeof s.videoAssets.$inferSelect, analysisId: string, lang: Language) {
    const [analysis] = await this.db
      .select()
      .from(s.videoAnalyses)
      .where(and(eq(s.videoAnalyses.id, analysisId), eq(s.videoAnalyses.videoId, video.id)));
    if (!analysis) throw new NotFoundError('Analysis');
    const facts =
      video.testCode === 'PUSH_UPS' && analysis.kind === 'reps' && coachingFacts(analysis.outputs);
    if (!facts) throw new RuleViolationError('no_coaching_data', 'Push-up measurements are required');
    const field = 'coaching_' + lang;
    const version = '2/' + this.config.META_COACHING_MODEL;
    const saved = z
      .object({ version: z.literal(version), advice: coachingView })
      .safeParse(analysis.outputs[field]);
    if (saved.success) return saved.data.advice;
    const key = analysisId + '/' + lang;
    const active = this.pending.get(key);
    if (active) return active;
    const generate = async () => {
      const [previous] = await this.db
        .select({ outputs: s.videoAnalyses.outputs })
        .from(s.videoAssets)
        .innerJoin(
          s.videoAnalyses,
          and(
            eq(s.videoAnalyses.videoId, s.videoAssets.id),
            eq(s.videoAnalyses.resultId, s.videoAssets.resultId),
          ),
        )
        .where(
          and(
            eq(s.videoAssets.athleteId, video.athleteId),
            eq(s.videoAssets.testCode, video.testCode),
            lt(s.videoAssets.createdAt, video.createdAt),
            isNull(s.videoAssets.deletedAt),
          ),
        )
        .orderBy(desc(s.videoAssets.createdAt))
        .limit(1);
      const advice = await generateCoaching(
        this.config,
        lang,
        facts,
        previous ? coachingFacts(previous.outputs) : null,
      );
      const patch = JSON.stringify({ [field]: { version, advice } });
      await this.db
        .update(s.videoAnalyses)
        .set({ outputs: sql`${s.videoAnalyses.outputs} || ${patch}::jsonb` })
        .where(eq(s.videoAnalyses.id, analysisId));
      return advice;
    };
    const work = generate().finally(() => this.pending.delete(key));
    this.pending.set(key, work);
    return work;
  }
}
