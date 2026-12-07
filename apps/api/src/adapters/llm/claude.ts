import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { NarrativeError, type NarrativeRequest, type NarrativeWriter } from './types';

const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['text'],
  properties: { text: { type: 'string', description: 'The drafted narrative, plain prose, no headings' } },
} as const;
const outputSchema = z.object({ text: z.string() });

const AUDIENCE: Record<NarrativeRequest['kind'], string> = {
  athlete_summary:
    'a short progress summary of one young athlete for the athlete, their guardian and coach. Encouraging, plain and specific; name one strength and one thing to work on when the facts support it',
  institution_report:
    'the narrative section of a monthly report on one sports institution for its head and the district sports officer. Factual and neutral; lead with what changed since the previous period',
  district_report:
    'the narrative section of a monthly report on one district for the district sports officer and the Directorate. Factual and neutral; lead with what changed since the previous period',
};

const SYSTEM = [
  'You draft text for Khel Pragati, the athlete-monitoring system of the Uttar Pradesh Sports Directorate.',
  'Write only from the JSON facts you are given. Every number you write must appear in the facts; shares (0 to 1) may be written as percentages.',
  'Do not invent figures, dates, rankings, comparisons or causes. If a fact is missing, leave it out.',
  'People and places appear as tokens in square brackets such as [ATHLETE] or [INSTITUTION]; use the tokens exactly as given and never guess a real name.',
  'Never judge talent, character or medical matters. No headings, lists or markdown: plain sentences.',
].join(' ');

/** Claude drafts the narrative with a structured-output schema; errors become NarrativeError for the fallback. */
export class ClaudeNarrativeWriter implements NarrativeWriter {
  readonly name = 'claude';
  constructor(
    private readonly client: Anthropic,
    readonly model: string,
  ) {}

  async write(req: NarrativeRequest): Promise<string> {
    const language =
      req.lang === 'hi' ? 'Hindi (Devanagari script, simple everyday words)' : 'English (Indian usage)';
    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'low', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
        system: SYSTEM,
        messages: [
          {
            role: 'user',
            content: `Write ${AUDIENCE[req.kind]}. Language: ${language}. At most ${req.maxWords} words.\n\nFacts:\n${JSON.stringify(req.facts, null, 2)}`,
          },
        ],
      });
    } catch (err) {
      if (err instanceof Anthropic.APIError)
        throw new NarrativeError(
          'ai_unavailable',
          `The AI writer failed (status ${err.status ?? 'unknown'})`,
        );
      throw new NarrativeError('ai_unavailable', 'The AI writer could not be reached');
    }
    if (message.stop_reason === 'refusal') throw new NarrativeError('ai_refused', 'The AI writer declined');
    const text = message.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text;
    try {
      return outputSchema.parse(JSON.parse(text ?? '')).text.trim();
    } catch {
      throw new NarrativeError('unreadable', 'The AI writer returned text that could not be read');
    }
  }
}

/** Claude when a key is configured; otherwise no writer, and narratives come from templates. */
export function createNarrativeWriter(env: {
  ANTHROPIC_API_KEY: string;
  ANTHROPIC_MODEL: string;
}): NarrativeWriter | undefined {
  if (!env.ANTHROPIC_API_KEY) return undefined;
  return new ClaudeNarrativeWriter(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), env.ANTHROPIC_MODEL);
}
