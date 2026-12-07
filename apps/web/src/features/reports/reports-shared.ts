import type { ReportKind } from '@khel/api-client';
import type { SubjectLevel } from './SubjectPicker';

/** What each standard report is about and the period it covers (mirrors the API's REPORT_KINDS). */
export const KINDS: {
  kind: ReportKind;
  subject: SubjectLevel;
  period: 'month' | 'quarter';
  schedulable: boolean;
}[] = [
  { kind: 'institution_monthly', subject: 'institution', period: 'month', schedulable: true },
  { kind: 'district_monthly', subject: 'district', period: 'month', schedulable: true },
  { kind: 'state_quarterly', subject: 'state', period: 'quarter', schedulable: true },
  { kind: 'athlete_progress', subject: 'athlete', period: 'month', schedulable: false },
  { kind: 'coach_review_pack', subject: 'coach', period: 'quarter', schedulable: false },
];

export const kindOf = (k: string) => KINDS.find((x) => x.kind === k) ?? KINDS[0]!;

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
