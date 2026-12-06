import { and, asc, eq, inArray } from 'drizzle-orm';
import { parseVoiceLog, type Labelled, type VoiceDraft, type VoiceVocabulary } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { ConfigService } from '../config/service';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { TrainingReads } from './reads';

/** Reason-code lists the voice parser reads (admin-editable, FR-ADM-02). */
export const VOICE_CATEGORIES = {
  sessionTypes: 'session_type',
  absenceReasons: 'absence_reason',
  bodyAreas: 'body_area',
} as const;

/**
 * A parser turns a transcript into a draft. The rule-based parser in `@khel/core` is the default and also
 * runs on phones offline; an LLM-backed parser can be plugged in here when one is configured (P18).
 */
export interface VoiceLogParser {
  readonly name: string;
  parse(
    transcript: string,
    roster: { id: string; nameEn: string; nameHi: string | null }[],
    vocab: VoiceVocabulary,
  ): Promise<VoiceDraft>;
}

export const ruleBasedParser: VoiceLogParser = {
  name: 'rules',
  parse: async (transcript, roster, vocab) => parseVoiceLog(transcript, roster, vocab),
};

/** Voice entry (FR-TRN-08): transcript → editable draft for one squad. Nothing is saved here. */
export class VoiceService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly reads: TrainingReads,
    private readonly parser: VoiceLogParser = ruleBasedParser,
  ) {}

  async vocabulary(): Promise<VoiceVocabulary> {
    const rows = await this.db
      .select({
        category: s.reasonCodes.category,
        code: s.reasonCodes.code,
        en: s.reasonCodes.labelEn,
        hi: s.reasonCodes.labelHi,
      })
      .from(s.reasonCodes)
      .where(
        and(eq(s.reasonCodes.active, true), inArray(s.reasonCodes.category, Object.values(VOICE_CATEGORIES))),
      )
      .orderBy(asc(s.reasonCodes.sortOrder));
    const list = (category: string): Labelled[] =>
      rows.filter((r) => r.category === category).map((r) => [r.code, r.en, r.hi] as const);
    return {
      sessionTypes: list(VOICE_CATEGORIES.sessionTypes),
      absenceReasons: list(VOICE_CATEGORIES.absenceReasons),
      bodyAreas: list(VOICE_CATEGORIES.bodyAreas),
      rpeAnchors: await this.config.get<[number, string, string][]>('training.rpe_anchors'),
    };
  }

  async parse(user: AuthUser, squadId: string, transcript: string) {
    await this.policy.assertSquad(user, 'training.record', squadId);
    const roster = await this.reads.roster(squadId);
    const draft = await this.parser.parse(transcript, roster, await this.vocabulary());
    return { ...draft, parser: this.parser.name };
  }
}
