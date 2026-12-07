import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { parseMedal, parsePerformance, parseResultSheet, parseSheetDate, type SheetRow } from '@khel/core';

/** An uploaded result sheet: a CSV or text export, a phone photo, or a scanned PDF. */
export interface SheetFile {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}

export type ExtractionErrorCode =
  'unsupported_file' | 'unreadable' | 'ai_unavailable' | 'ai_refused' | 'too_long';

/** Why a sheet could not be read; the job records it and the reviewer falls back to CSV or hand entry. */
export class ExtractionError extends Error {
  constructor(
    readonly code: ExtractionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ExtractionError';
  }
}

/**
 * Reads the rows off a result sheet (FR-CMP-04). Rows are suggestions only: nothing becomes a result until
 * a reviewer confirms each one.
 */
export interface SheetExtractor {
  readonly name: string;
  extract(file: SheetFile): Promise<SheetRow[]>;
}

const TEXT_TYPES = new Set(['text/csv', 'text/plain', 'text/tab-separated-values']);
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
type ImageType = (typeof IMAGE_TYPES)[number];
const isImage = (t: string): t is ImageType => (IMAGE_TYPES as readonly string[]).includes(t);

/** The deterministic reader: CSV and text exports only. Used when no AI key is configured. */
export class TextSheetExtractor implements SheetExtractor {
  readonly name = 'text';
  async extract(file: SheetFile): Promise<SheetRow[]> {
    if (!TEXT_TYPES.has(file.mimeType))
      throw new ExtractionError(
        'unsupported_file',
        'Photos and PDFs need the AI sheet reader, which is not set up on this server. Upload the sheet as CSV or enter the results by hand.',
      );
    const rows = parseResultSheet(new TextDecoder().decode(file.bytes));
    if (!rows.length)
      throw new ExtractionError(
        'unreadable',
        'No header row naming the athlete column was found in the sheet',
      );
    return rows;
  }
}

/** What Claude returns: the cells as printed; dates, times and medals are normalised by core code. */
const OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rows'],
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'dob', 'institution', 'event', 'performance', 'rank', 'medal'],
        properties: {
          name: { type: 'string', description: 'Athlete name exactly as printed, in its own script' },
          dob: { type: ['string', 'null'], description: 'Date of birth as printed, or null' },
          institution: { type: ['string', 'null'], description: 'School, club, hostel or team, or null' },
          event: { type: ['string', 'null'], description: 'Event or category as printed, or null' },
          performance: {
            type: ['string', 'null'],
            description:
              'Time, distance, height or score exactly as printed (e.g. "12.81", "1:02.33", "DNF"), or null',
          },
          rank: { type: ['integer', 'null'], description: 'Finishing position, or null' },
          medal: {
            type: ['string', 'null'],
            description: 'Medal as printed (Gold, Silver, Bronze, स्वर्ण…), or null',
          },
        },
      },
    },
  },
} as const;

const outputSchema = z.object({
  rows: z.array(
    z.object({
      name: z.string(),
      dob: z.string().nullable(),
      institution: z.string().nullable(),
      event: z.string().nullable(),
      performance: z.string().nullable(),
      rank: z.number().int().nullable(),
      medal: z.string().nullable(),
    }),
  ),
});

const SYSTEM = [
  'You transcribe sports competition result sheets from Uttar Pradesh, India, for a government athlete-monitoring system.',
  'Sheets may be printed or handwritten, in English, Hindi or both. Transcribe one entry per athlete row, in sheet order.',
  'Copy every cell exactly as written: do not translate or transliterate names, do not convert times or dates, and do not guess a value you cannot read; use null instead.',
  'Skip title rows, headers, officials’ names, signatures and totals. If the page is not a result sheet, return no rows.',
].join(' ');

/**
 * Photographed or scanned sheets go to Claude with a structured-output schema; CSV and text sheets go to the
 * deterministic reader without any API call.
 */
export class ClaudeSheetExtractor implements SheetExtractor {
  readonly name = 'claude';
  private readonly text = new TextSheetExtractor();
  constructor(
    private readonly client: Anthropic,
    private readonly model: string,
  ) {}

  async extract(file: SheetFile): Promise<SheetRow[]> {
    if (TEXT_TYPES.has(file.mimeType)) return this.text.extract(file);
    const data = Buffer.from(file.bytes).toString('base64');
    let source: Anthropic.Beta.BetaContentBlockParam;
    if (file.mimeType === 'application/pdf')
      source = { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } };
    else if (isImage(file.mimeType))
      source = { type: 'image', source: { type: 'base64', media_type: file.mimeType, data } };
    else throw new ExtractionError('unsupported_file', `Sheets of type ${file.mimeType} cannot be read`);

    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: 16000,
        // On a policy decline the API retries on the model's default fallback inside the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: OUTPUT_SCHEMA } },
        system: SYSTEM,
        messages: [
          {
            role: 'user',
            content: [
              source,
              { type: 'text', text: `Transcribe every athlete row of this result sheet (${file.fileName}).` },
            ],
          },
        ],
      });
    } catch (err) {
      throw toExtractionError(err);
    }

    if (message.stop_reason === 'refusal')
      throw new ExtractionError('ai_refused', 'The AI reader declined this file. Enter the results by hand.');
    if (message.stop_reason === 'max_tokens')
      throw new ExtractionError(
        'too_long',
        'The sheet has too many rows to read at once. Upload it in parts.',
      );
    const text = message.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text;
    let parsed: z.infer<typeof outputSchema>;
    try {
      parsed = outputSchema.parse(JSON.parse(text ?? ''));
    } catch {
      throw new ExtractionError('unreadable', 'The AI reader returned rows that could not be read');
    }
    return parsed.rows
      .filter((r) => r.name.trim())
      .map((r, i) => ({
        rowNo: i + 1,
        name: r.name.trim(),
        dob: r.dob ? parseSheetDate(r.dob) : null,
        institution: r.institution?.trim() || null,
        event: r.event?.trim() || null,
        performance: r.performance ? parsePerformance(r.performance) : null,
        rank: r.rank,
        medal: parseMedal(r.medal),
      }));
  }
}

/** The SDK already retried what can be retried; what is left is reported, never a stack trace. */
function toExtractionError(err: unknown): ExtractionError {
  if (err instanceof Anthropic.RateLimitError)
    return new ExtractionError('ai_unavailable', 'The AI reader is busy. Try again in a few minutes.');
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError)
    return new ExtractionError(
      'ai_unavailable',
      'The AI reader is not authorised. Ask the administrator to check its key.',
    );
  if (err instanceof Anthropic.BadRequestError)
    return new ExtractionError(
      'unreadable',
      'The AI reader could not accept this file. Try a clearer photo or a PDF.',
    );
  if (err instanceof Anthropic.APIError)
    return new ExtractionError(
      'ai_unavailable',
      `The AI reader failed (status ${err.status ?? 'unknown'}). Try again later.`,
    );
  return new ExtractionError('ai_unavailable', 'The AI reader could not be reached. Try again later.');
}

/** Claude when a key is configured, otherwise the CSV/text reader. */
export function createSheetExtractor(env: {
  ANTHROPIC_API_KEY: string;
  ANTHROPIC_MODEL: string;
}): SheetExtractor {
  if (!env.ANTHROPIC_API_KEY) return new TextSheetExtractor();
  return new ClaudeSheetExtractor(new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }), env.ANTHROPIC_MODEL);
}
