import { z } from 'zod';
import { cueOption, type ChallengeDetails, type CueId } from '@khel/core';
import type { Env } from '../../env';

export async function pickChallenge(
  env: Env,
  options: ChallengeDetails['options'],
  history: unknown,
  previous: unknown,
): Promise<{ suggested: CueId; source: 'meta' | 'rules' }> {
  const fallback = { suggested: options[0]!.cue, source: 'rules' as const };
  if (!env.META_API_KEY) return fallback;
  try {
    const response = await fetch('https://api.meta.ai/v1/chat/completions', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + env.META_API_KEY, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model: env.META_COACHING_MODEL,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'developer',
            content:
              'Choose one eligible push-up cue for the next experiment. Consider the attempt numbers, earlier set patterns and outcomes when the athlete tried this cue. Prefer repeatable evidence over a single outcome. Return JSON with cue and reps: copy one eligible cue and a nonempty subset of its supporting rep numbers. No prose.',
          },
          { role: 'user', content: JSON.stringify({ options, history, previous }) },
        ],
      }),
    });
    if (!response.ok) return fallback;
    const data = z
      .object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) })
      .parse(await response.json());
    const selected = cueOption.parse(JSON.parse(data.choices[0]!.message.content));
    const eligible = options.find((o) => o.cue === selected.cue);
    if (!eligible || !selected.reps.every((n) => eligible.reps.includes(n))) return fallback;
    return { suggested: eligible.cue, source: 'meta' };
  } catch {
    return fallback;
  }
}
