import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type CaseSummary } from '@khel/api-client';
import type { CaseState } from '@khel/core';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { pick, useLang, useLookups } from '../registry/shared';

/** Reason-code options of one category (intervention types, outcomes, dismiss and snooze reasons). */
export function useCodes(category: string) {
  const lang = useLang();
  const q = useLookups();
  return (q.data?.reasonCodes[category] ?? []).map((c) => ({
    code: c.code,
    label: pick(lang, c.labelEn, c.labelHi),
  }));
}

/** Label of one reason code, falling back to the code itself. */
export function useCodeLabel() {
  const lang = useLang();
  const q = useLookups();
  return (category: string, code: string | null | undefined) => {
    if (!code) return '';
    const hit = q.data?.reasonCodes[category]?.find((c) => c.code === code);
    return hit ? pick(lang, hit.labelEn, hit.labelHi) : code;
  };
}

export function CaseStateBadge({ state }: { state: CaseState }) {
  const { t } = useTranslation();
  const tone = state === 'new' ? 'action' : state === 'follow_up_due' ? 'insight' : 'neutral';
  return <Badge tone={tone}>{t(`alerts.state.${state}`)}</Badge>;
}

/** Deadline, with "Overdue" in words (never colour alone) and any snooze. */
export function Deadline({
  c,
}: {
  c: Pick<CaseSummary, 'deadlineAt' | 'overdue' | 'snoozedUntil' | 'state'>;
}) {
  const { t } = useTranslation();
  if (c.state === 'resolved' || c.state === 'dismissed') return null;
  const snoozed = c.snoozedUntil && new Date(c.snoozedUntil) > new Date();
  return (
    <span className="text-xs tabular">
      {c.overdue ? (
        <span className="font-semibold text-danger">{`${t('alerts.overdue')} · ${fmtDate(c.deadlineAt)}`}</span>
      ) : (
        <span className="text-ink-muted">{t('alerts.due', { date: fmtDate(c.deadlineAt) })}</span>
      )}
      {snoozed && (
        <span className="block text-ink-muted">
          {t('alerts.snoozedUntil', { date: fmtDate(c.snoozedUntil) })}
        </span>
      )}
    </span>
  );
}

export function subjectName(c: CaseSummary, lang: 'en' | 'hi') {
  if (c.athleteName) return pick(lang, c.athleteName, c.athleteNameHi);
  if (c.institutionName) return pick(lang, c.institutionName, c.institutionNameHi);
  return '—';
}

/**
 * Shared success and error handling for case actions: refresh the inbox and the case, and on a version
 * conflict say so and reload instead of showing a raw 412.
 */
export function useCaseActionHandlers(caseId: string) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const toast = useToast();
  const refresh = () => qc.invalidateQueries({ queryKey: ['alerts'] });
  return {
    onSuccess: async (message = t('alerts.saved')) => {
      toast({ tone: 'success', message });
      await refresh();
    },
    onError: async (e: Error) => {
      if (e instanceof ApiError && e.status === 412) {
        toast({ tone: 'error', message: t('alerts.conflict') });
        await qc.invalidateQueries({ queryKey: ['alerts', 'case', caseId] });
      } else toast({ tone: 'error', message: e.message });
    },
  };
}
