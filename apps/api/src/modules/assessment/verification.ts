import { createHash } from 'node:crypto';
import { and, asc, eq, notInArray, sql } from 'drizzle-orm';
import { EVIDENCE_MAX_BYTES, uuidv7, type EVIDENCE_MIME_TYPES } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { FileStorage } from '../../adapters/storage';
import { NotFoundError, RuleViolationError, ValidationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

export interface EvidenceUpload {
  fileName: string;
  mimeType: (typeof EVIDENCE_MIME_TYPES)[number];
  dataBase64: string;
}

const r = s.results;

/**
 * Exceptional results (FR-ASM-07): held until evidence is attached and a district officer verifies them.
 * Until then they count for nothing that selects athletes (talent signals read `usableForSelection`).
 * Evidence photos also document paper-mode test days (a photo of the filled score sheet).
 */
export class ResultVerification {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly storage: FileStorage,
  ) {}

  /** Exceptional results still waiting for a decision, oldest first, within the capability's scope. */
  async held(user: AuthUser, capability: 'results.view' | 'results.verify') {
    const scope = await this.policy.athleteFilter(user, capability);
    return this.db
      .select({
        id: r.id,
        athleteId: r.athleteId,
        humanId: s.athletes.humanId,
        nameEn: s.athletes.nameEn,
        nameHi: s.athletes.nameHi,
        institutionName: s.institutions.name,
        testCode: r.testCode,
        testName: s.testVersions.nameEn,
        testNameHi: s.testVersions.nameHi,
        value: r.value,
        unit: r.unit,
        method: r.method,
        measuredOn: r.measuredOn,
        eventId: r.eventId,
        verification: r.verification,
        hasEvidence: sql<boolean>`${r.evidenceFileId} is not null`,
      })
      .from(r)
      .innerJoin(s.athletes, eq(s.athletes.id, r.athleteId))
      .innerJoin(s.testVersions, eq(s.testVersions.id, r.testVersionId))
      .leftJoin(s.institutions, eq(s.institutions.id, s.athletes.primaryInstitutionId))
      .where(
        and(
          eq(r.exceptional, true),
          eq(r.superseded, false),
          notInArray(r.verification, ['verified', 'rejected']),
          scope,
        ),
      )
      .orderBy(asc(r.measuredOn), asc(r.createdAt))
      .limit(500);
  }

  /** Attaches a photo or scan to a result; an exceptional result then waits for the district's decision. */
  async attachToResult(user: AuthUser, resultId: string, upload: EvidenceUpload, tx: DbOrTx) {
    const result = await this.result(resultId, tx);
    await this.policy.assertAthlete(user, 'results.enter', result.athleteId, tx);
    if (result.verification === 'verified' || result.verification === 'rejected')
      throw new RuleViolationError('already_decided', 'This result has already been verified or rejected');
    const fileId = await this.store(user, 'result_evidence', upload, tx);
    await tx
      .update(r)
      .set({
        evidenceFileId: fileId,
        verification: result.exceptional ? 'evidence_attached' : result.verification,
        updatedAt: new Date(),
      })
      .where(eq(r.id, resultId));
    await this.log(user, 'result.evidence', 'result', resultId, { fileId, fileName: upload.fileName }, tx);
    return { fileId };
  }

  /** Attaches the photo of a paper score sheet to a test day. */
  async attachToEvent(user: AuthUser, eventId: string, upload: EvidenceUpload, tx: DbOrTx) {
    await this.policy.assertEvent(user, 'assessments.manage', eventId, tx);
    const fileId = await this.store(user, 'score_sheet', upload, tx);
    await tx
      .update(s.assessmentEvents)
      .set({ sheetFileId: fileId, version: sql`${s.assessmentEvents.version} + 1`, updatedAt: new Date() })
      .where(eq(s.assessmentEvents.id, eventId));
    await this.log(user, 'assessment_event.sheet', 'assessment_event', eventId, { fileId }, tx);
    return { fileId };
  }

  /** The district's decision. Verifying needs evidence; rejecting does not (the value stays, excluded). */
  async decide(
    user: AuthUser,
    resultId: string,
    decision: 'verified' | 'rejected',
    note: string | null,
    tx: DbOrTx,
  ) {
    const result = await this.result(resultId, tx);
    await this.policy.assertAthlete(user, 'results.verify', result.athleteId, tx);
    if (!result.exceptional)
      throw new RuleViolationError('not_held', 'Only exceptional results wait for verification');
    if (result.verification === 'verified' || result.verification === 'rejected')
      throw new RuleViolationError('already_decided', 'This result has already been verified or rejected');
    if (decision === 'verified' && !result.evidenceFileId)
      throw new RuleViolationError('evidence_required', 'Attach a photo or video still before verifying', [
        { path: 'decision', message: 'Evidence is required' },
      ]);
    await tx
      .update(r)
      .set({ verification: decision, verifiedBy: user.userId, verifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(r.id, resultId));
    await this.log(user, `result.${decision}`, 'result', resultId, { note }, tx);
    return { id: resultId, verification: decision };
  }

  /** The evidence file of a result in the reader's scope. */
  async evidence(user: AuthUser, resultId: string) {
    const result = await this.result(resultId, this.db);
    await this.policy.assertAthlete(user, 'results.view', result.athleteId);
    if (!result.evidenceFileId) throw new NotFoundError('Evidence');
    return this.read(result.evidenceFileId);
  }

  /** The score-sheet photo of a test day in the reader's scope. */
  async sheetPhoto(user: AuthUser, eventId: string) {
    await this.policy.assertEvent(user, 'results.view', eventId);
    const [event] = await this.db
      .select({ fileId: s.assessmentEvents.sheetFileId })
      .from(s.assessmentEvents)
      .where(eq(s.assessmentEvents.id, eventId));
    if (!event?.fileId) throw new NotFoundError('Score sheet photo');
    return this.read(event.fileId);
  }

  private async read(fileId: string) {
    const [file] = await this.db.select().from(s.files).where(eq(s.files.id, fileId));
    if (!file) throw new NotFoundError('File');
    const bytes = await this.storage.get(file.storageKey);
    if (!bytes) throw new NotFoundError('File');
    return { bytes, mimeType: file.mimeType, fileName: file.fileName };
  }

  private async result(id: string, ex: DbOrTx) {
    const [row] = await ex.select().from(r).where(eq(r.id, id));
    if (!row) throw new NotFoundError('Result');
    return row;
  }

  private async store(user: AuthUser, kind: string, upload: EvidenceUpload, tx: DbOrTx) {
    const bytes = Buffer.from(upload.dataBase64, 'base64');
    if (!bytes.length || bytes.length > EVIDENCE_MAX_BYTES)
      throw new ValidationError(`Files up to ${EVIDENCE_MAX_BYTES / 1024 / 1024} MB can be attached`, [
        { path: 'dataBase64', message: 'Too large' },
      ]);
    const id = uuidv7();
    const key = `${kind}/${new Date().toISOString().slice(0, 7)}/${id}`;
    await this.storage.put(key, bytes);
    await tx.insert(s.files).values({
      id,
      kind,
      fileName: upload.fileName,
      mimeType: upload.mimeType,
      sizeBytes: bytes.length,
      storageKey: key,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      uploadedBy: user.userId,
    });
    return id;
  }

  private log(
    user: AuthUser,
    action: string,
    objectType: string,
    objectId: string,
    details: Record<string, unknown>,
    tx: DbOrTx,
  ) {
    return this.audit.append(
      { actorUserId: user.userId, actorRole: user.role, action, objectType, objectId, details },
      tx,
    );
  }
}
