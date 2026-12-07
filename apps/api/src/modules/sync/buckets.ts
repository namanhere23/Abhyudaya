import { sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { SyncReadEntity } from '@khel/core';
import { schema as s } from '@khel/db';

/**
 * Bump when a bucket gains or loses columns: the cursor fingerprint includes it, so devices pull their
 * whole scope again once and every stored row has the new shape. 2: squads carry their timetable.
 * 3: progress status and metric scores (P10), so a device that synced before the first analytics run gets them.
 * 4: goals (P11). 5: competition results (P12).
 */
export const BUCKET_SHAPE_VERSION = 5;

/** The rows one user may hold on a device, as SQL sets built from the central policy filters. */
export interface ScopeSets {
  /** Condition on `athletes` (scope + relationship + break-glass). */
  athleteWhere: SQL;
  /** Condition on `squads`. */
  squadWhere: SQL;
  /** Condition on `coaches`, or null when the role cannot list coaches. */
  coachWhere: SQL | null;
}

export interface Bucket {
  entity: SyncReadEntity;
  table: PgTable;
  serverSeq: PgColumn;
  deletedAt: PgColumn;
  /** Allow-listed columns: only these leave the server (minors' contacts and medical notes never do). */
  columns: Record<string, PgColumn>;
  where: (sets: ScopeSets) => SQL;
  /** Rows that are live but must be removed from devices (e.g. a merged athlete record). */
  removed?: SQL;
}

const athleteIds = (x: ScopeSets) => sql`(select athletes.id from athletes where ${x.athleteWhere})`;
const squadIds = (x: ScopeSets) => sql`(select squads.id from squads where ${x.squadWhere})`;
const institutionIds = (x: ScopeSets) =>
  sql`(select squads.institution_id from squads where ${x.squadWhere}
       union select athletes.primary_institution_id from athletes where ${x.athleteWhere})`;

const sync = <T extends { serverSeq: PgColumn; deletedAt: PgColumn; version: PgColumn; id: PgColumn }>(
  t: T,
) => ({ serverSeq: t.serverSeq, deletedAt: t.deletedAt, id: t.id, version: t.version });

/**
 * What a device receives (ADR-0002). Order matters only for readability; every change carries its global
 * server sequence, and devices apply pages in sequence order.
 */
export const BUCKETS: Bucket[] = [
  {
    entity: 'institutions',
    table: s.institutions,
    ...sync(s.institutions),
    columns: {
      id: s.institutions.id,
      humanId: s.institutions.humanId,
      name: s.institutions.name,
      nameHi: s.institutions.nameHi,
      type: s.institutions.type,
      districtId: s.institutions.districtId,
      defaultPresent: s.institutions.defaultPresent,
      version: s.institutions.version,
    },
    where: (x) => sql`${s.institutions.id} in ${institutionIds(x)}`,
  },
  {
    entity: 'squads',
    table: s.squads,
    ...sync(s.squads),
    columns: {
      id: s.squads.id,
      institutionId: s.squads.institutionId,
      sportId: s.squads.sportId,
      name: s.squads.name,
      ageBand: s.squads.ageBand,
      timetable: s.squads.timetable,
      active: s.squads.active,
      version: s.squads.version,
    },
    where: (x) => x.squadWhere,
  },
  {
    entity: 'squad_coaches',
    table: s.squadCoaches,
    ...sync(s.squadCoaches),
    columns: {
      id: s.squadCoaches.id,
      squadId: s.squadCoaches.squadId,
      coachId: s.squadCoaches.coachId,
      role: s.squadCoaches.role,
      validFrom: s.squadCoaches.validFrom,
      validTo: s.squadCoaches.validTo,
      version: s.squadCoaches.version,
    },
    where: (x) => sql`${s.squadCoaches.squadId} in ${squadIds(x)}`,
  },
  {
    entity: 'coaches',
    table: s.coaches,
    ...sync(s.coaches),
    // Names only: coach development data is field-restricted (PRD §20.5).
    columns: {
      id: s.coaches.id,
      humanId: s.coaches.humanId,
      nameEn: s.coaches.nameEn,
      nameHi: s.coaches.nameHi,
      primaryInstitutionId: s.coaches.primaryInstitutionId,
      version: s.coaches.version,
    },
    where: (x) =>
      sql`(${x.coachWhere ?? sql`false`} or ${s.coaches.id} in (select sc.coach_id from squad_coaches sc where sc.squad_id in ${squadIds(x)}))`,
  },
  {
    entity: 'athletes',
    table: s.athletes,
    ...sync(s.athletes),
    // No phone, e-mail or address: minors' contact details stay on the server.
    columns: {
      id: s.athletes.id,
      humanId: s.athletes.humanId,
      nameEn: s.athletes.nameEn,
      nameHi: s.athletes.nameHi,
      dateOfBirth: s.athletes.dateOfBirth,
      sex: s.athletes.sex,
      photoUrl: s.athletes.photoUrl,
      paraClassification: s.athletes.paraClassification,
      primaryInstitutionId: s.athletes.primaryInstitutionId,
      primarySportId: s.athletes.primarySportId,
      consentStatus: s.athletes.consentStatus,
      consentPurposes: s.athletes.consentPurposes,
      status: s.athletes.status,
      version: s.athletes.version,
    },
    where: (x) => x.athleteWhere,
    removed: sql`${s.athletes.status} = 'merged'`,
  },
  {
    entity: 'enrolments',
    table: s.enrolments,
    ...sync(s.enrolments),
    columns: {
      id: s.enrolments.id,
      athleteId: s.enrolments.athleteId,
      institutionId: s.enrolments.institutionId,
      sportId: s.enrolments.sportId,
      squadId: s.enrolments.squadId,
      isPrimary: s.enrolments.isPrimary,
      status: s.enrolments.status,
      startOn: s.enrolments.startOn,
      endOn: s.enrolments.endOn,
      version: s.enrolments.version,
    },
    where: (x) => sql`${s.enrolments.athleteId} in ${athleteIds(x)}`,
  },
  {
    entity: 'training_sessions',
    table: s.trainingSessions,
    ...sync(s.trainingSessions),
    columns: {
      id: s.trainingSessions.id,
      squadId: s.trainingSessions.squadId,
      coachId: s.trainingSessions.coachId,
      sessionDate: s.trainingSessions.sessionDate,
      startTime: s.trainingSessions.startTime,
      plannedMinutes: s.trainingSessions.plannedMinutes,
      actualMinutes: s.trainingSessions.actualMinutes,
      typeTags: s.trainingSessions.typeTags,
      squadRpe: s.trainingSessions.squadRpe,
      load: s.trainingSessions.load,
      notes: s.trainingSessions.notes,
      source: s.trainingSessions.source,
      approvalStatus: s.trainingSessions.approvalStatus,
      version: s.trainingSessions.version,
    },
    where: (x) => sql`${s.trainingSessions.squadId} in ${squadIds(x)}`,
  },
  {
    entity: 'attendance',
    table: s.attendance,
    ...sync(s.attendance),
    columns: {
      id: s.attendance.id,
      sessionId: s.attendance.sessionId,
      athleteId: s.attendance.athleteId,
      status: s.attendance.status,
      reason: s.attendance.reason,
      rpe: s.attendance.rpe,
      isGuest: s.attendance.isGuest,
      version: s.attendance.version,
    },
    where: (x) =>
      sql`${s.attendance.athleteId} in ${athleteIds(x)} and ${s.attendance.sessionId} in (select ts.id from training_sessions ts where ts.squad_id in ${squadIds(x)})`,
  },
  {
    entity: 'assessment_events',
    table: s.assessmentEvents,
    ...sync(s.assessmentEvents),
    columns: {
      id: s.assessmentEvents.id,
      institutionId: s.assessmentEvents.institutionId,
      squadId: s.assessmentEvents.squadId,
      batteryId: s.assessmentEvents.batteryId,
      name: s.assessmentEvents.name,
      scheduledOn: s.assessmentEvents.scheduledOn,
      heldOn: s.assessmentEvents.heldOn,
      status: s.assessmentEvents.status,
      version: s.assessmentEvents.version,
    },
    where: (x) =>
      sql`(${s.assessmentEvents.squadId} in ${squadIds(x)} or (${s.assessmentEvents.squadId} is null and ${s.assessmentEvents.institutionId} in ${institutionIds(x)}))`,
  },
  {
    entity: 'results',
    table: s.results,
    ...sync(s.results),
    columns: {
      id: s.results.id,
      eventId: s.results.eventId,
      athleteId: s.results.athleteId,
      testVersionId: s.results.testVersionId,
      testCode: s.results.testCode,
      attempts: s.results.attempts,
      value: s.results.value,
      unit: s.results.unit,
      method: s.results.method,
      measuredOn: s.results.measuredOn,
      verification: s.results.verification,
      exceptional: s.results.exceptional,
      status: s.results.status,
      supersedesId: s.results.supersedesId,
      superseded: s.results.superseded,
      confirmedOutlier: s.results.confirmedOutlier,
      version: s.results.version,
    },
    where: (x) => sql`${s.results.athleteId} in ${athleteIds(x)}`,
  },
  {
    entity: 'progress_status',
    table: s.progressStatus,
    ...sync(s.progressStatus),
    columns: {
      id: s.progressStatus.id,
      athleteId: s.progressStatus.athleteId,
      cycleEnd: s.progressStatus.cycleEnd,
      compositeC: s.progressStatus.compositeC,
      status: s.progressStatus.status,
      reasons: s.progressStatus.reasons,
      ruleVersion: s.progressStatus.ruleVersion,
      isLatest: s.progressStatus.isLatest,
      version: s.progressStatus.version,
    },
    where: (x) => sql`${s.progressStatus.athleteId} in ${athleteIds(x)}`,
  },
  {
    entity: 'metric_scores',
    table: s.metricScores,
    ...sync(s.metricScores),
    columns: {
      id: s.metricScores.id,
      athleteId: s.metricScores.athleteId,
      metricCode: s.metricScores.metricCode,
      asOf: s.metricScores.asOf,
      score: s.metricScores.score,
      coverage: s.metricScores.coverage,
      band: s.metricScores.band,
      version: s.metricScores.version,
    },
    where: (x) => sql`${s.metricScores.athleteId} in ${athleteIds(x)}`,
  },
  {
    // Coach notes on a goal stay on the server.
    entity: 'goals',
    table: s.goals,
    ...sync(s.goals),
    columns: {
      id: s.goals.id,
      athleteId: s.goals.athleteId,
      kind: s.goals.kind,
      titleEn: s.goals.titleEn,
      titleHi: s.goals.titleHi,
      testCode: s.goals.testCode,
      metricCode: s.goals.metricCode,
      baselineValue: s.goals.baselineValue,
      targetValue: s.goals.targetValue,
      unit: s.goals.unit,
      direction: s.goals.direction,
      startOn: s.goals.startOn,
      targetDate: s.goals.targetDate,
      status: s.goals.status,
      version: s.goals.version,
    },
    where: (x) => sql`${s.goals.athleteId} in ${athleteIds(x)}`,
  },
  {
    entity: 'competition_results',
    table: s.competitionResults,
    ...sync(s.competitionResults),
    columns: {
      id: s.competitionResults.id,
      competitionId: s.competitionResults.competitionId,
      athleteId: s.competitionResults.athleteId,
      eventId: s.competitionResults.eventId,
      ageCategory: s.competitionResults.ageCategory,
      round: s.competitionResults.round,
      performance: s.competitionResults.performance,
      unit: s.competitionResults.unit,
      rank: s.competitionResults.rank,
      medal: s.competitionResults.medal,
      verification: s.competitionResults.verification,
      normalised: s.competitionResults.normalised,
      supersedesId: s.competitionResults.supersedesId,
      superseded: s.competitionResults.superseded,
      version: s.competitionResults.version,
    },
    where: (x) => sql`${s.competitionResults.athleteId} in ${athleteIds(x)}`,
  },
];
