import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AthleteRow, CompetitionStatus, SportEvent } from '@khel/api-client';
import type { VerificationState } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';

const STATUS_TONE: Record<CompetitionStatus, 'action' | 'insight' | 'neutral'> = {
  approved: 'action',
  proposed: 'insight',
  rejected: 'neutral',
};

export function CompetitionStatusBadge({ status }: { status: CompetitionStatus }) {
  const { t } = useTranslation();
  return <Badge tone={STATUS_TONE[status]}>{t(`competition.status.${status}`)}</Badge>;
}

/** Verification of a competition result; the label carries the meaning, the tone only groups it. */
export function ResultVerificationBadge({ state }: { state: VerificationState }) {
  const { t } = useTranslation();
  return (
    <Badge
      tone={state === 'verified' ? 'action' : state === 'rejected' ? 'neutral' : 'insight'}
      className={state === 'rejected' ? 'text-danger' : undefined}
    >
      {t(`competition.verificationState.${state}`)}
    </Badge>
  );
}

/** A performance in its unit: times keep two decimals, places and points none. */
export const fmtPerformance = (value: number | null | undefined, unit: string | null | undefined) =>
  value === null || value === undefined
    ? '—'
    : `${fmtNumber(value, unit === 'rank' || unit === 'points' ? 0 : 2)}${unit && unit !== 'rank' ? ` ${unit}` : ''}`;

/** Events of a sport, for result entry; they change rarely. */
export function useSportEvents(sportId: string | undefined) {
  const { client } = useSession();
  return useQuery<SportEvent[]>({
    queryKey: ['competitions', 'events', sportId],
    queryFn: () => client.competitions.events(sportId),
    enabled: !!sportId,
    staleTime: 30 * 60_000,
  });
}

export interface PickedAthlete {
  id: string;
  name: string;
  humanId: string;
}

/** Finds an athlete in scope by name or ID; the chosen one shows with a "change" button. */
export function AthletePicker({
  value,
  onChange,
  sportId,
  label,
  error,
}: {
  value: PickedAthlete | null;
  onChange: (a: PickedAthlete | null) => void;
  sportId?: string;
  label: string;
  error?: string;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const [q, setQ] = useState('');
  const listId = useId();
  const search = useQuery({
    queryKey: ['competitions', 'athlete-search', q, sportId],
    queryFn: () => client.registry.athletes.list({ q, sportId, limit: 8 }),
    enabled: !value && q.trim().length >= 2,
  });
  if (value)
    return (
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm font-medium" title={value.humanId}>
          {value.name}
        </span>
        <Button size="sm" variant="ghost" onClick={() => onChange(null)}>
          {t('competition.results.change')}
        </Button>
      </div>
    );
  const items: AthleteRow[] = search.data?.items ?? [];
  return (
    <Field label={label} error={error} className="min-w-48">
      {({ id, describedBy, invalid }) => (
        <div className="relative">
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            aria-controls={listId}
            placeholder={t('competition.results.searchAthlete')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q.trim().length >= 2 && (
            <ul
              id={listId}
              className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-line bg-surface shadow"
            >
              {items.length === 0 && !search.isPending ? (
                <li className="px-3 py-2 text-sm text-ink-muted">{t('competition.results.noAthletes')}</li>
              ) : (
                items.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      className="w-full px-3 py-2 text-start text-sm hover:bg-sunken focus-visible:bg-sunken"
                      onClick={() => {
                        onChange({ id: a.id, name: pick(lang, a.nameEn, a.nameHi), humanId: a.humanId });
                        setQ('');
                      }}
                    >
                      {pick(lang, a.nameEn, a.nameHi)}{' '}
                      <span className="text-xs text-ink-muted tabular">{a.humanId}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
      )}
    </Field>
  );
}
