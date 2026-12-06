import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { EventStatus, TestDefinition } from '@khel/api-client';
import type { VerificationState } from '@khel/core';
import { Badge, type BadgeTone } from '../../components/ui/StatusChip';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';

const EVENT_TONE: Record<EventStatus, BadgeTone> = {
  planned: 'neutral',
  in_progress: 'action',
  submitted: 'insight',
  locked: 'neutral',
};

export function EventStatusBadge({ status }: { status: EventStatus }) {
  const { t } = useTranslation();
  return <Badge tone={EVENT_TONE[status]}>{t(`assessment.status.${status}`)}</Badge>;
}

export function VerificationBadge({ state }: { state: VerificationState }) {
  const { t } = useTranslation();
  return (
    <Badge
      tone={state === 'verified' ? 'action' : state === 'rejected' ? 'neutral' : 'insight'}
      className={state === 'rejected' ? 'text-danger' : undefined}
    >
      {t(`assessment.verify.state.${state}`)}
    </Badge>
  );
}

/** The test library; definitions change rarely, so one fetch serves the session. */
export function useTestLibrary() {
  const { client } = useSession();
  return useQuery({
    queryKey: ['assessment', 'tests'],
    queryFn: () => client.assessment.tests.list(),
    staleTime: 10 * 60_000,
  });
}

/** A test's name in the reader's language. */
export function useTestName() {
  const lang = useLang();
  return (t: Pick<TestDefinition, 'nameEn' | 'nameHi'> | undefined) =>
    t ? pick(lang, t.nameEn, t.nameHi) : '';
}

/** Formats a measured value with its test's decimals. */
export const fmtValue = (v: number | null | undefined, decimals: number) =>
  v === null || v === undefined
    ? '—'
    : v.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Signed change, e.g. "+0.12" or "−3". */
export const fmtChange = (v: number, decimals: number) =>
  `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmtValue(Math.abs(v), decimals)}`;

/** File types the evidence and sheet-photo uploads accept. */
export const EVIDENCE_TYPES = 'image/jpeg,image/png,image/webp,application/pdf';
