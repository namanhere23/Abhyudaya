/**
 * AI drafting of narratives (FR-NAR-01, 02, 04). The writer only ever sees pseudonymised facts: the
 * narratives service replaces names, IDs and phone numbers with tokens before calling it, checks every number
 * in the reply against the facts, and falls back to a deterministic template when the writer is missing,
 * fails or invents a figure.
 */

export type NarrativeKind = 'athlete_summary' | 'institution_report' | 'district_report';

export interface NarrativeRequest {
  kind: NarrativeKind;
  lang: 'en' | 'hi';
  maxWords: number;
  /** Pseudonymised facts; tokens such as `[ATHLETE]` stand for people and places. */
  facts: Record<string, unknown>;
}

export class NarrativeError extends Error {
  constructor(
    readonly code: 'ai_unavailable' | 'ai_refused' | 'unreadable',
    message: string,
  ) {
    super(message);
    this.name = 'NarrativeError';
  }
}

export interface NarrativeWriter {
  readonly name: string;
  /** The model recorded with each draft. */
  readonly model: string;
  write(req: NarrativeRequest): Promise<string>;
}
