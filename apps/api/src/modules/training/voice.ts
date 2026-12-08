import { and, asc, eq, inArray } from 'drizzle-orm';
import { parseVoiceLog, type Labelled, type VoiceReplyField, type VoiceVocabulary } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { ConfigService } from '../config/service';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { TrainingReads } from './reads';
import { MetaSessionVoice } from './meta-voice';

/** Reason-code lists the voice parser reads (admin-editable, FR-ADM-02). */
export const VOICE_CATEGORIES = {
  sessionTypes: 'session_type',
  absenceReasons: 'absence_reason',
  bodyAreas: 'body_area',
} as const;

/** Voice entry (FR-TRN-08): transcript → editable draft for one squad. Nothing is saved here. */
export class VoiceService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly reads: TrainingReads,
    private readonly meta: MetaSessionVoice,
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

  async transcribe(user: AuthUser, squadId: string, audio: string, locale: string) {
    await this.policy.assertSquad(user, 'training.record', squadId);
    return this.meta.transcribe(audio, locale);
  }

  async parse(
    user: AuthUser,
    squadId: string,
    transcript: string,
    useMeta = false,
    replyTo?: VoiceReplyField,
  ) {
    await this.policy.assertSquad(user, 'training.record', squadId);
    const roster = await this.reads.roster(squadId);
    const vocabulary = await this.vocabulary();
    if (useMeta && this.meta.configured) {
      try {
        return { ...(await this.meta.draft(transcript, roster, vocabulary, replyTo)), parser: 'meta' };
      } catch {
        // A rejected or ungrounded response still leaves the coach an editable local draft.
      }
    }
    return { ...parseVoiceLog(transcript, roster, vocabulary, replyTo), parser: 'rules' };
  }
}
