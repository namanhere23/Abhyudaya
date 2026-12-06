import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ApprovalStatus, VoiceVocabularyDto } from '@khel/api-client';
import { Badge } from '../../components/ui/StatusChip';
import { useSession } from '../../lib/session';
import { pick, useLang, useLookups } from '../registry/shared';

export type Lang = 'en' | 'hi';

/** A reason code's label in the reader's language (absence reasons, session types, body areas, injury types). */
export function useCodeLabel() {
  const lookups = useLookups();
  const lang = useLang();
  return (category: string, code: string | null | undefined): string => {
    if (!code) return '';
    const hit = lookups.data?.reasonCodes[category]?.find((r) => r.code === code);
    return hit ? pick(lang, hit.labelEn, hit.labelHi) : code;
  };
}

/** Codes of one category, for pickers. */
export function useCodes(category: string) {
  const lookups = useLookups();
  return lookups.data?.reasonCodes[category] ?? [];
}

/** Effort anchors and parsing vocabulary (only users who record sessions may read them). */
export function useVocabulary(enabled: boolean) {
  const { client } = useSession();
  return useQuery<VoiceVocabularyDto>({
    queryKey: ['training', 'vocabulary'],
    queryFn: () => client.training.voice.vocabulary(),
    staleTime: 30 * 60_000,
    enabled,
  });
}

/** The anchor that describes an effort value: the highest anchor at or below it. */
export function anchorFor(
  anchors: readonly (readonly [number, string, string])[],
  value: number,
  lang: Lang,
) {
  let best: readonly [number, string, string] | undefined;
  for (const a of anchors) if (a[0] <= value && (!best || a[0] > best[0])) best = a;
  return best ? (lang === 'hi' ? best[2] : best[1]) : '';
}

export function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  const { t } = useTranslation();
  if (status === 'not_required') return null;
  return (
    <Badge
      tone={status === 'pending' ? 'insight' : 'neutral'}
      className={status === 'rejected' ? 'text-danger' : undefined}
    >
      {t(`training.approval.status.${status}`)}
    </Badge>
  );
}

export const fmtPercent = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`;

export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
