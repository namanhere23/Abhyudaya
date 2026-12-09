import { useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ApiError, type MatchSetup } from '@khel/api-client';
import type { CourtDefinition } from '@khel/core';
import { Badge } from '../../components/ui/StatusChip';
import { fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick } from '../registry/shared';

/** Courts, thresholds and detector settings come from the server's reference data; they change rarely. */
export function useMatchSetup() {
  const { client } = useSession();
  return useQuery<MatchSetup>({
    queryKey: ['match', 'setup'],
    queryFn: () => client.match.setup(),
    staleTime: 30 * 60_000,
  });
}

/** A refusal in the reader's language when its code is known, else the server's own words. */
export function matchError(t: TFunction, e: unknown): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : String(e);
  const code = e.problem?.code;
  const key = `match.errors.${code}`;
  return code && t(key) !== key ? t(key) : e.message;
}

export function MatchStatusBadge({ status }: { status: 'draft' | 'confirmed' }) {
  const { t } = useTranslation();
  return <Badge tone={status === 'confirmed' ? 'action' : 'insight'}>{t(`match.status.${status}`)}</Badge>;
}

export const courtName = (
  lang: 'en' | 'hi',
  court: Pick<CourtDefinition, 'name' | 'nameHi'> | null | undefined,
  code: string,
) => (court ? pick(lang, court.name, court.nameHi) : code);

/** "4:05" for a clip or rally length. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Metres with Indian grouping and no decimals above 100 m. */
export const fmtMetres = (m: number) => fmtNumber(m, m >= 100 ? 0 : 1);

/** Team A plays from the near end of the picture, team B from the far end. */
export const TEAMS = ['A', 'B'] as const;
