import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import type { ExtractedRow, Extraction, RowReview } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';
import { AthletePicker, type PickedAthlete } from './shared';

/**
 * Review of an extracted result sheet (FR-CMP-04): every row is checked against the sheet, with the
 * suggested athlete, and confirmed, corrected or rejected. Results are saved only by "Save".
 */
export function ExtractionPage() {
  const { id = '', jobId = '' } = useParams();
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const key = ['competitions', 'extraction', jobId];
  const q = useQuery({ queryKey: key, queryFn: () => client.competitions.extractions.get(jobId) });
  const review = useMutation({
    mutationFn: ({ rowNo, body }: { rowNo: number; body: RowReview }) =>
      client.competitions.extractions.review(jobId, rowNo, body),
    onSuccess: (job) => qc.setQueryData(key, job),
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const complete = useMutation({
    mutationFn: () => client.competitions.extractions.complete(jobId),
    onSuccess: async (out) => {
      toast({ tone: 'success', message: t('competition.extraction.completed', { count: out.created }) });
      await qc.invalidateQueries({ queryKey: ['competitions'] });
      void navigate(`/competitions/${id}`);
    },
  });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const job = q.data;
  const pending = job.rows.filter((r) => r.status === 'pending').length;
  const confirmed = job.rows.filter((r) => r.status === 'confirmed').length;
  const open = job.status === 'reviewing';
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('competition.extraction.title')}
        intro={`${job.fileName} · ${fmtDate(job.createdAt)} · ${t('competition.extraction.intro')}`}
      />
      <ul className="flex flex-col gap-3" aria-label={t('competition.extraction.title')}>
        {job.rows.map((r) => (
          <li key={r.rowNo}>
            <RowCard
              job={job}
              row={r}
              disabled={!open}
              busy={review.isPending && review.variables?.rowNo === r.rowNo}
              onReview={(body) => review.mutate({ rowNo: r.rowNo, body })}
            />
          </li>
        ))}
      </ul>
      {complete.isError && <ErrorState error={complete.error} />}
      {open && (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-line bg-surface py-3">
          <span className="text-sm" role="status">
            {t('competition.extraction.pending', { count: pending })}
          </span>
          <Button disabled={pending > 0} loading={complete.isPending} onClick={() => complete.mutate()}>
            {t('competition.extraction.complete', { count: confirmed })}
          </Button>
        </div>
      )}
    </div>
  );
}

function RowCard({
  job,
  row: r,
  disabled,
  busy,
  onReview,
}: {
  job: Extraction;
  row: ExtractedRow;
  disabled: boolean;
  busy: boolean;
  onReview: (body: RowReview) => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const c = r.corrected ?? {};
  const suggested: PickedAthlete | null = r.match
    ? { id: r.match.athleteId, name: r.match.name, humanId: r.match.humanId }
    : null;
  const [athlete, setAthlete] = useState<PickedAthlete | null>(
    c.athleteId && c.athleteId !== r.match?.athleteId
      ? { id: c.athleteId, name: '', humanId: '' }
      : suggested,
  );
  const [eventId, setEventId] = useState(c.eventId ?? '');
  const [performance, setPerformance] = useState(String(c.performance ?? r.performance ?? ''));
  const [rank, setRank] = useState(String(c.rank ?? r.rank ?? ''));
  const asRead = [r.dob ? fmtDate(r.dob) : null, r.institution, r.event].filter(Boolean).join(' · ');
  const tone = r.status === 'confirmed' ? 'action' : r.status === 'rejected' ? 'neutral' : 'insight';
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const locked = disabled || r.status !== 'pending';
  return (
    <div
      className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-3"
      aria-label={`${r.rowNo}. ${r.name}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-ink-muted">{t('competition.extraction.asRead')}</p>
          <p className="font-semibold">
            <span className="tabular text-ink-muted">{r.rowNo}. </span>
            {r.name}
          </p>
          {asRead && <p className="text-sm text-ink-muted">{asRead}</p>}
        </div>
        <Badge tone={tone}>{t(`competition.extraction.rowStatus.${r.status}`)}</Badge>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_7rem_5rem]">
        <div>
          <p className="text-xs text-ink-muted">{t('competition.extraction.match')}</p>
          {locked ? (
            <p className="text-sm">{athlete?.name || suggested?.name || '—'}</p>
          ) : (
            <AthletePicker label={t('competition.results.athlete')} value={athlete} onChange={setAthlete} />
          )}
          {r.match && athlete?.id === r.match.athleteId && (
            <p className="text-xs text-ink-muted">
              {r.match.humanId} ·{' '}
              {t('competition.extraction.score', { percent: fmtNumber(r.match.score * 100, 0) })}
            </p>
          )}
          {!r.match && !athlete && (
            <p className="text-xs text-ink-muted">{t('competition.extraction.noMatch')}</p>
          )}
        </div>
        <Select
          aria-label={`${t('competition.results.event')} ${r.rowNo}`}
          disabled={locked}
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
        >
          <option value="" />
          {job.events.map((e) => (
            <option key={e.id} value={e.id}>
              {pick(lang, e.name, e.nameHi)}
            </option>
          ))}
        </Select>
        <Input
          aria-label={`${t('competition.results.performance')} ${r.rowNo}`}
          inputMode="decimal"
          disabled={locked}
          value={performance}
          onChange={(e) => setPerformance(e.target.value)}
        />
        <Input
          aria-label={`${t('competition.results.rank')} ${r.rowNo}`}
          inputMode="numeric"
          disabled={locked}
          value={rank}
          onChange={(e) => setRank(e.target.value)}
        />
      </div>
      {!disabled && (
        <div className="flex flex-wrap gap-2">
          {r.status === 'pending' ? (
            <>
              <Button
                size="sm"
                loading={busy}
                disabled={!athlete || !eventId}
                onClick={() =>
                  onReview({
                    status: 'confirmed',
                    athleteId: athlete?.id ?? null,
                    eventId: eventId || null,
                    performance: num(performance),
                    rank: num(rank),
                  })
                }
              >
                {t('competition.extraction.confirm')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                loading={busy}
                onClick={() => onReview({ status: 'rejected' })}
              >
                {t('competition.extraction.reject')}
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" loading={busy} onClick={() => onReview({ status: 'pending' })}>
              {t('competition.extraction.undo')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
