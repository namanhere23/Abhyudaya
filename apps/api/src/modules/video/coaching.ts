import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { alignmentReport } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { Env } from '../../env';
import { AppError, NotFoundError, RuleViolationError } from '../../lib/errors';

const sentence = z.string().trim().min(1).max(650);
export const coachingView = z.object({
  observation: sentence,
  nextSet: sentence,
  formSteps: z.array(sentence).length(3),
  progression: sentence,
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
  const alignment = alignmentReport.safeParse(outputs.alignment);
  return {
    attempted: reps.length,
    accepted: reps.filter((r) => r.status === 'valid').length,
    partial: reps.filter((r) => r.status === 'partial').length,
    tooFast: reps.filter((r) => r.status === 'too_fast').length,
    criteria: thresholds.success ? thresholds.data : null,
    ...(alignment.success && {
      bodyLine: {
        assessedReps: alignment.data.assessedReps,
        totalReps: alignment.data.totalReps,
        examples: alignment.data.findings.slice(0, 8).map(({ rep, kind }) => ({ rep, kind })),
      },
    }),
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
    'Address the athlete directly as their push-up coach. Write a practical personalized review.',
    'In observation, explain what went well and the highest priority for practice. When available cite depth and time',
    'in seconds, or a specific rep whose verdict explains your cue. Distinguish partial attempts from accepted reps.',
    'In nextSet, prescribe a manageable practice target based on this set and explain what to focus on and why.',
    'In formSteps, give exactly three distinct instructions for setup, lowering, and pressing back up, in that order.',
    'Each instruction should include a physical action and a simple way to feel or check it during practice.',
    'Describe unmeasured positions as things to try or self-check. Never claim you saw them.',
    'In progression, tell the athlete what to check in the next recording, when to add a rep and what to adjust',
    'if the target is missed. For a clean set, emphasize repeatability before increasing reps.',
    'If a supporting exercise would address the measured limitation, explain how to do it and why it helps.',
    'Use short paragraphs and everyday language, about 120 to 180 words in total. Give each section a distinct purpose.',
    'Partial means insufficient depth. Too fast may be a tracking error. Missing data is unknown.',
    'Elbow angle and time do not establish back, hip, wrist or shoulder alignment, fatigue or injury.',
    'Only bodyLine examples support a hip alignment observation: hipsLow or hipsHigh means the hip tracked below or above',
    'the shoulder-to-ankle line in the side view. Refer to the flagged rep and give a cue for moving shoulders and hips together.',
    'Unassessed reps are unknown. Never infer spinal curvature or declare form perfect from this check.',
    'Only compare sets when previous data exists. Qualify progress if criteria differ or are unknown.',
    'Do not invent measurements. Use plain ' + (lang === 'hi' ? 'Hindi in Devanagari' : 'English') + '.',
    'Return only JSON: {"observation":"...", "nextSet":"...", "formSteps":["...","...","..."], "progression":"...", "exercise":null}. Exercise may be a string.',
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
      signal: AbortSignal.timeout(60_000),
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
    const version = '3/' + this.config.META_COACHING_MODEL;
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
