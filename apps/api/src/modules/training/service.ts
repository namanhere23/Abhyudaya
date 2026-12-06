import { and, eq, sql } from 'drizzle-orm';
import {
  isFutureSession,
  istToday,
  needsApproval,
  sessionLoad,
  type AttendancePayload,
  type SessionSave,
  type TrainingSessionPayload,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { uuidv7 } from '@khel/core';
import { ForbiddenError, NotFoundError, PreconditionFailedError, RuleViolationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { ConfigService } from '../config/service';
import type { CaptureGate } from '../registry/consent';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

type SessionRow = typeof s.trainingSessions.$inferSelect;
type AttendanceRow = typeof s.attendance.$inferSelect;
type Approval = SessionRow['approvalStatus'];

export interface WriteContext {
  user: AuthUser;
  tx: DbOrTx;
  deviceId?: string | null;
  /** The version the writer last saw; a mismatch on master data is a conflict (server wins). */
  baseVersion?: number | null;
  isDemo?: boolean;
}

export interface WriteOutcome<T> {
  row: T;
  created: boolean;
}

/**
 * Training log writes (TRN). Used by the REST routes and by offline sync, so a session recorded on a phone in
 * a field passes exactly the same checks as one typed into the web console.
 *
 * Late entries (FR-TRN-04): a session older than `training.late_entry_days`, or a change to one, is saved but
 * waits as `pending` until the institution head approves it; summaries count only sessions that do not need
 * approval or were approved. An approver's own late entry is approved as it is saved.
 */
export class TrainingService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly consent: CaptureGate,
    private readonly config: ConfigService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async upsertSession(p: TrainingSessionPayload, ctx: WriteContext): Promise<WriteOutcome<SessionRow>> {
    const { user, tx } = ctx;
    await this.policy.assertSquad(user, 'training.record', p.squadId, tx);
    const today = istToday(this.now());
    if (isFutureSession(p.sessionDate, today))
      throw new RuleViolationError(
        'future_session',
        'A session cannot be logged for a day that has not happened',
        [{ path: 'sessionDate', message: 'Choose today or an earlier day' }],
      );
    const load = sessionLoad(p.squadRpe, p.actualMinutes);
    const [existing] = await tx.select().from(s.trainingSessions).where(eq(s.trainingSessions.id, p.id));
    const approval = await this.approvalFor(user, p.squadId, p.sessionDate, existing?.approvalStatus, tx);

    if (existing) {
      if (existing.deletedAt) throw new NotFoundError('Training session');
      if (existing.squadId !== p.squadId)
        throw new RuleViolationError('squad_changed', 'A session cannot move to another squad');
      if (ctx.baseVersion != null && ctx.baseVersion !== existing.version)
        throw new PreconditionFailedError();
      const [row] = await tx
        .update(s.trainingSessions)
        .set({
          sessionDate: p.sessionDate,
          startTime: p.startTime ?? null,
          plannedMinutes: p.plannedMinutes ?? null,
          actualMinutes: p.actualMinutes,
          typeTags: p.typeTags,
          squadRpe: p.squadRpe,
          load,
          notes: p.notes ?? null,
          ...approval,
          updatedAt: new Date(),
        })
        .where(eq(s.trainingSessions.id, p.id))
        .returning();
      await this.audit.append(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'training_session.update',
          objectType: 'training_session',
          objectId: p.id,
          deviceId: ctx.deviceId ?? null,
          details: { before: pick(existing), after: pick(row!) },
          isDemo: ctx.isDemo,
        },
        tx,
      );
      return { row: row!, created: false };
    }

    const coachId = await this.coachIdFor(user, tx);
    const [row] = await tx
      .insert(s.trainingSessions)
      .values({
        id: p.id,
        squadId: p.squadId,
        coachId,
        sessionDate: p.sessionDate,
        startTime: p.startTime ?? null,
        plannedMinutes: p.plannedMinutes ?? null,
        actualMinutes: p.actualMinutes,
        typeTags: p.typeTags,
        squadRpe: p.squadRpe,
        load,
        notes: p.notes ?? null,
        source: p.source,
        enteredBy: user.userId,
        deviceId: ctx.deviceId ?? null,
        ...approval,
      })
      .returning();
    await this.audit.append(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        action: 'training_session.create',
        objectType: 'training_session',
        objectId: p.id,
        deviceId: ctx.deviceId ?? null,
        details: {
          squadId: p.squadId,
          sessionDate: p.sessionDate,
          load,
          approvalStatus: row!.approvalStatus,
        },
        isDemo: ctx.isDemo,
      },
      tx,
    );
    return { row: row!, created: true };
  }

  /**
   * Attendance is last-writer-wins per (session, athlete) in server arrival order (ADR-0002). The value it
   * replaced is kept in the audit event, so an overwritten mark can always be found. A change to a session
   * outside the late-entry window sends the session back for approval.
   */
  async upsertAttendance(p: AttendancePayload, ctx: WriteContext): Promise<WriteOutcome<AttendanceRow>> {
    const { user, tx } = ctx;
    const [session] = await tx
      .select()
      .from(s.trainingSessions)
      .where(and(eq(s.trainingSessions.id, p.sessionId), sql`${s.trainingSessions.deletedAt} is null`));
    if (!session) throw new NotFoundError('Training session');
    await this.policy.assertSquad(user, 'training.record', session.squadId, tx);
    const enrolled = await tx
      .select({ id: s.enrolments.id })
      .from(s.enrolments)
      .where(
        and(
          eq(s.enrolments.squadId, session.squadId),
          eq(s.enrolments.athleteId, p.athleteId),
          sql`${s.enrolments.deletedAt} is null and ${s.enrolments.status} in ('active', 'on_leave')`,
        ),
      )
      .limit(1);
    if (!enrolled.length)
      throw new RuleViolationError('not_in_squad', 'This athlete is not enrolled in the session’s squad');
    await this.consent.gate(p.athleteId, 'attendance', tx);

    const [before] = await tx
      .select()
      .from(s.attendance)
      .where(and(eq(s.attendance.sessionId, p.sessionId), eq(s.attendance.athleteId, p.athleteId)));
    if (
      before &&
      before.status === p.status &&
      before.reason === (p.reason ?? null) &&
      before.rpe === (p.rpe ?? null)
    )
      return { row: before, created: false }; // unchanged: nothing to approve or audit
    const values = {
      status: p.status,
      reason: p.reason ?? null,
      rpe: p.rpe ?? null,
      updatedBy: user.userId,
      updatedAt: new Date(),
      deletedAt: null,
    };
    const [row] = await tx
      .insert(s.attendance)
      .values({ id: p.id, sessionId: p.sessionId, athleteId: p.athleteId, ...values })
      .onConflictDoUpdate({ target: [s.attendance.sessionId, s.attendance.athleteId], set: values })
      .returning();
    await this.audit.append(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        action: before ? 'attendance.update' : 'attendance.create',
        objectType: 'attendance',
        objectId: row!.id,
        deviceId: ctx.deviceId ?? null,
        details: {
          sessionId: p.sessionId,
          athleteId: p.athleteId,
          after: { status: row!.status, reason: row!.reason, rpe: row!.rpe },
          ...(before
            ? {
                before: {
                  status: before.status,
                  reason: before.reason,
                  rpe: before.rpe,
                  by: before.updatedBy,
                },
              }
            : {}),
        },
        isDemo: ctx.isDemo,
      },
      tx,
    );
    // A new mark made in the same save as a new session is covered by the session's own approval state.
    const approval = await this.approvalFor(
      user,
      session.squadId,
      session.sessionDate,
      session.approvalStatus,
      tx,
    );
    if (approval.approvalStatus !== session.approvalStatus)
      await tx.update(s.trainingSessions).set(approval).where(eq(s.trainingSessions.id, session.id));
    return { row: row!, created: !before };
  }

  /**
   * Saves a session and the marks that changed in one transaction (the web console and the REST API). Each
   * mark passes the same checks as an offline one; if any fails, nothing is saved.
   */
  async saveSession(user: AuthUser, id: string, body: SessionSave): Promise<SessionRow> {
    return this.db.transaction(async (tx) => {
      const { marks, version, ...session } = body;
      const ctx: WriteContext = { user, tx, baseVersion: version ?? null };
      await this.upsertSession({ ...session, id }, ctx);
      for (const [i, m] of marks.entries()) {
        try {
          await this.upsertAttendance({ id: uuidv7(), sessionId: id, ...m }, { user, tx });
        } catch (err) {
          if (err instanceof RuleViolationError)
            throw new RuleViolationError(err.code, err.message, [
              { path: `marks.${i}.athleteId`, message: err.message },
            ]);
          throw err;
        }
      }
      const [row] = await tx.select().from(s.trainingSessions).where(eq(s.trainingSessions.id, id));
      return row!;
    });
  }

  /** The institution head (or district) approves or rejects a late entry (FR-TRN-04). */
  async decide(
    user: AuthUser,
    id: string,
    decision: 'approved' | 'rejected',
    note: string | null,
  ): Promise<SessionRow> {
    return this.db.transaction(async (tx) => {
      const [session] = await tx
        .select()
        .from(s.trainingSessions)
        .where(and(eq(s.trainingSessions.id, id), sql`${s.trainingSessions.deletedAt} is null`));
      if (!session) throw new NotFoundError('Training session');
      await this.policy.assertSquad(user, 'training.approve', session.squadId, tx);
      if (session.approvalStatus !== 'pending')
        throw new RuleViolationError(
          'not_pending',
          'Only a session waiting for approval can be approved or rejected',
        );
      const [row] = await tx
        .update(s.trainingSessions)
        .set({ approvalStatus: decision, approvedBy: user.userId, updatedAt: new Date() })
        .where(eq(s.trainingSessions.id, id))
        .returning();
      await this.audit.append(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: `training_session.${decision === 'approved' ? 'approve' : 'reject'}`,
          objectType: 'training_session',
          objectId: id,
          details: { note, sessionDate: session.sessionDate },
        },
        tx,
      );
      return row!;
    });
  }

  /** Approval state for a write: unchanged inside the window; outside it, pending unless the writer may approve. */
  private async approvalFor(
    user: AuthUser,
    squadId: string,
    sessionDate: string,
    current: Approval | undefined,
    tx: DbOrTx,
  ): Promise<{ approvalStatus: Approval; approvedBy?: string | null }> {
    const days = await this.config.getNumber('training.late_entry_days', tx);
    if (!needsApproval(sessionDate, istToday(this.now()), days))
      return { approvalStatus: current ?? 'not_required' };
    if (await this.mayApprove(user, squadId, tx))
      return { approvalStatus: 'approved', approvedBy: user.userId };
    return { approvalStatus: 'pending', approvedBy: null };
  }

  private async mayApprove(user: AuthUser, squadId: string, tx: DbOrTx): Promise<boolean> {
    try {
      await this.policy.assertSquad(user, 'training.approve', squadId, tx);
      return true;
    } catch (err) {
      if (err instanceof ForbiddenError || err instanceof NotFoundError) return false;
      throw err;
    }
  }

  private async coachIdFor(user: AuthUser, tx: DbOrTx): Promise<string | null> {
    const [c] = await tx
      .select({ id: s.coaches.id })
      .from(s.coaches)
      .where(and(eq(s.coaches.userId, user.userId), sql`${s.coaches.deletedAt} is null`))
      .limit(1);
    return c?.id ?? null;
  }
}

const pick = (r: SessionRow) => ({
  sessionDate: r.sessionDate,
  actualMinutes: r.actualMinutes,
  squadRpe: r.squadRpe,
  load: r.load,
  typeTags: r.typeTags,
  notes: r.notes,
  approvalStatus: r.approvalStatus,
  version: r.version,
});
