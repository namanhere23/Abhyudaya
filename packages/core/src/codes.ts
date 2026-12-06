/**
 * System vocabulary: the permission model's roles, hierarchy levels and lifecycle states.
 * These are part of the software contract (code branches on them). Business data — sports, tests,
 * thresholds, weights, badges — is NOT defined here; it lives in the database (reference seed).
 */

export const ROLES = [
  'coach',
  'test_admin',
  'institution_head',
  'medical_staff',
  'district_officer',
  'division_officer',
  'directorate',
  'sports_scientist',
  'mis_admin',
  'auditor',
  'panel_member',
  'athlete',
  'guardian',
] as const;
export type Role = (typeof ROLES)[number];

/** Hierarchy levels a user's scope can be anchored to (PRD §20.2). */
export const SCOPE_LEVELS = ['state', 'division', 'district', 'institution', 'squad', 'self'] as const;
export type ScopeLevel = (typeof SCOPE_LEVELS)[number];

export const SEXES = ['F', 'M', 'X'] as const;
export type Sex = (typeof SEXES)[number];

export const ENROLMENT_STATUSES = ['active', 'on_leave', 'transferred', 'exited'] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

export const ATTENDANCE_STATUSES = [
  'present',
  'absent',
  'leave',
  'sick',
  'injured',
  'competition',
  'unexplained',
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const VERIFICATION_STATES = ['unverified', 'evidence_attached', 'verified', 'rejected'] as const;
export type VerificationState = (typeof VERIFICATION_STATES)[number];

export const MEASUREMENT_METHODS = ['manual', 'hand_timed', 'electronic', 'video'] as const;
export type MeasurementMethod = (typeof MEASUREMENT_METHODS)[number];

export const PROGRESS_STATUSES = ['on_track', 'watch', 'stalled', 'declining', 'insufficient_data'] as const;
export type ProgressStatus = (typeof PROGRESS_STATUSES)[number];

export const CASE_STATES = [
  'new',
  'acknowledged',
  'action_planned',
  'follow_up_due',
  'resolved',
  'dismissed',
] as const;
export type CaseState = (typeof CASE_STATES)[number];

export const CONSENT_PURPOSES = [
  'development_monitoring',
  'video',
  'external_sharing',
  'guardian_messages',
] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];

export const CONSENT_METHODS = ['paper_guardian_otp', 'digital_otp', 'other_legal_basis'] as const;
export type ConsentMethod = (typeof CONSENT_METHODS)[number];

export const INSTITUTION_TYPES = [
  'stadium',
  'sports_hostel',
  'sports_college',
  'coe',
  'khelo_india_centre',
  'other',
] as const;
export type InstitutionType = (typeof INSTITUTION_TYPES)[number];

export const EMPLOYMENT_TYPES = ['regular', 'contractual', 'part_time'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const FACILITY_CONDITIONS = ['good', 'fair', 'poor', 'unavailable'] as const;
export type FacilityCondition = (typeof FACILITY_CONDITIONS)[number];

export const COMPETITION_LEVELS = [
  'institution',
  'district',
  'division',
  'state',
  'national',
  'international',
] as const;
export type CompetitionLevel = (typeof COMPETITION_LEVELS)[number];

export const SUBJECT_TYPES = ['athlete', 'coach', 'institution'] as const;
export type SubjectType = (typeof SUBJECT_TYPES)[number];

export const LANGUAGES = ['en', 'hi'] as const;
export type Language = (typeof LANGUAGES)[number];
