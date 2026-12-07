import type { NarrativeRequest, NarrativeWriter } from './types';

export * from './types';
export * from './claude';

/**
 * Test and development writer: records every request (so tests can inspect what would leave the server)
 * and answers with a scripted reply.
 */
export class RecordingNarrativeWriter implements NarrativeWriter {
  readonly name = 'recording';
  readonly model = 'recording';
  readonly requests: NarrativeRequest[] = [];
  constructor(private readonly reply: (req: NarrativeRequest) => string | Promise<string>) {}
  async write(req: NarrativeRequest): Promise<string> {
    this.requests.push(structuredClone(req));
    return this.reply(req);
  }
}
