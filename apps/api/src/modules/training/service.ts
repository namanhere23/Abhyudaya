import { and, eq, sql } from 'drizzle-orm';
import { sessionLoad, type AttendancePayload, type TrainingSessionPayload } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import { NotFoundError, PreconditionFailedError, RuleViolationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { CaptureGate } from '../registry/consent';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

type SessionRow = typeof s.trainingSessions.$inferSelect;
type AttendanceRow = typeof s.attendance.$inferSelect;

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
 * Training log writes (TRN). Used by the REST routes (P08) and by offline sync, so a session recorded on a
 * phone in a field passes exactly the same checks as one typed into the web console.
 */
export class TrainingService {
  constructor(
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly consent: CaptureGate,
  ) {}

  async upsertSession(p: TrainingSessionPayload, ctx: WriteContext): Promise<WriteOutcome<SessionRow>> {
    const { user, tx } = ctx;
    await this.policy.assertSquad(user, 'training.record', p.squadId, tx);
    const load = sessionLoad(p.squadRpe, p.actualMinutes);
    const [existing] = await tx.select().from(s.trainingSessions).where(eq(s.trainingSessions.id, p.id));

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
        details: { squadId: p.squadId, sessionDate: p.sessionDate, load },
        isDemo: ctx.isDemo,
      },
      tx,
    );
    return { row: row!, created: true };
  }

  /**
   * Attendance is last-writer-wins per (session, athlete) in server arrival order (ADR-0002). The value it
   * replaced is kept in the audit event, so an overwritten mark can always be found.
   */
  async upsertAttendance(p: AttendancePayload, ctx: WriteContext): Promise<WriteOutcome<AttendanceRow>> {
    const { user, tx } = ctx;
    const [session] = await tx
      .select({ id: s.trainingSessions.id, squadId: s.trainingSessions.squadId })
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
    return { row: row!, created: !before };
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
  version: r.version,
});
