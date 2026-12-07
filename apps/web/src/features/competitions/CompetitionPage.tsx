import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { EVIDENCE_MAX_BYTES } from '@khel/core';
import type { CompetitionDetail, CompetitionResult } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { EVIDENCE_TYPES } from '../assessments/shared';
import { TextField } from '../registry/form';
import { fileToBase64, PageHeader, pick, useLang } from '../registry/shared';
import { BoutDialog } from './BoutDialog';
import { ResultGrid } from './ResultGrid';
import { SheetUpload } from './SheetUpload';
import { CompetitionStatusBadge, fmtPerformance, ResultVerificationBadge } from './shared';

/** One competition: its details, the decision on a proposal, its results, and the ways to enter them. */
export function CompetitionPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const [mode, setMode] = useState<'none' | 'grid' | 'sheet'>('none');
  const [bout, setBout] = useState(false);
  const q = useQuery({
    queryKey: ['competitions', 'detail', id],
    queryFn: () => client.competitions.get(id),
  });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const c = q.data;
  const manage = can('competitions.manage') !== undefined && c.status === 'approved';
  const facts = [
    `${fmtDate(c.startOn)}${c.endOn !== c.startOn ? ` – ${fmtDate(c.endOn)}` : ''}`,
    t(`competition.level.${c.level}`),
    pick(lang, c.sportName, c.sportNameHi),
    c.venue,
    c.organiser,
    c.ageCategories.length ? c.ageCategories.join(', ') : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={pick(lang, c.name, c.nameHi)}
        intro={facts.join(' · ')}
        actions={
          manage && (
            <>
              <Button
                variant={mode === 'grid' ? 'primary' : 'secondary'}
                onClick={() => setMode(mode === 'grid' ? 'none' : 'grid')}
              >
                {t('competition.results.enter')}
              </Button>
              <Button
                variant={mode === 'sheet' ? 'primary' : 'secondary'}
                onClick={() => setMode(mode === 'sheet' ? 'none' : 'sheet')}
              >
                {t('competition.results.upload')}
              </Button>
              {c.headToHead && (
                <Button variant="secondary" onClick={() => setBout(true)}>
                  {t('competition.bouts.record')}
                </Button>
              )}
            </>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <CompetitionStatusBadge status={c.status} />
        {c.status === 'proposed' && (
          <span className="text-sm text-ink-muted">{t('competition.decision.waiting')}</span>
        )}
      </div>
      {c.canDecide && <DecisionBar c={c} />}
      {mode === 'grid' && <ResultGrid competition={c} onDone={() => setMode('none')} />}
      {mode === 'sheet' && <SheetUpload competition={c} />}
      {c.status === 'approved' && <ResultsTable competitionId={c.id} />}
      {bout && <BoutDialog competition={c} onClose={() => setBout(false)} />}
    </div>
  );
}

function DecisionBar({ c }: { c: CompetitionDetail }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [note, setNote] = useState('');
  const decide = useMutation({
    mutationFn: (d: 'approved' | 'rejected') => client.competitions.decide(c.id, d, note.trim() || undefined),
    onSuccess: async (_x, d) => {
      toast({ tone: 'success', message: t(`competition.decision.${d}`) });
      await qc.invalidateQueries({ queryKey: ['competitions'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  return (
    <Card>
      <CardBody className="flex flex-wrap items-end gap-2">
        <TextField
          className="min-w-60 flex-1"
          label={t('competition.decision.note')}
          value={note}
          onChange={setNote}
        />
        <Button
          loading={decide.isPending && decide.variables === 'approved'}
          onClick={() => decide.mutate('approved')}
        >
          {t('competition.decision.approve')}
        </Button>
        <Button
          variant="danger"
          loading={decide.isPending && decide.variables === 'rejected'}
          onClick={() => decide.mutate('rejected')}
        >
          {t('competition.decision.reject')}
        </Button>
      </CardBody>
    </Card>
  );
}

function ResultsTable({ competitionId }: { competitionId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['competitions', 'results', competitionId],
    queryFn: () => client.competitions.results.list(competitionId),
  });
  return (
    <Card>
      <CardHeader
        title={t('competition.detail.results')}
        description={t('competition.results.percentileHint')}
      />
      <CardBody>
        {q.isPending ? (
          <Skeleton className="h-40" />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : !q.data.length ? (
          <EmptyState>{t('competition.detail.noResults')}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-ink-muted">
                <tr>
                  <th className="px-2 py-2 text-start font-medium">{t('competition.results.event')}</th>
                  <th className="px-2 py-2 text-start font-medium">{t('competition.results.athlete')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('competition.results.rank')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('competition.results.performance')}</th>
                  <th className="px-2 py-2 text-start font-medium">{t('competition.results.medal')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('competition.results.percentile')}</th>
                  <th className="px-2 py-2 text-start font-medium">
                    {t('competition.results.verification')}
                  </th>
                  <th className="px-2 py-2 text-start font-medium">{t('competition.results.evidence')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {q.data.map((r) => (
                  <tr key={r.id}>
                    <td className="px-2 py-2">
                      {pick(lang, r.eventName, r.eventNameHi)}
                      {r.ageCategory && <span className="block text-xs text-ink-muted">{r.ageCategory}</span>}
                    </td>
                    <td className="px-2 py-2">
                      <Link className="underline" to={`/athletes/${r.athleteId}`}>
                        {pick(lang, r.nameEn, r.nameHi)}
                      </Link>
                      <span className="block text-xs text-ink-muted tabular">{r.humanId}</span>
                    </td>
                    <td className="px-2 py-2 text-end tabular">{fmtNumber(r.rank)}</td>
                    <td className="px-2 py-2 text-end tabular">{fmtPerformance(r.performance, r.unit)}</td>
                    <td className="px-2 py-2">{r.medal ? t(`competition.medal.${r.medal}`) : ''}</td>
                    <td
                      className="px-2 py-2 text-end tabular"
                      title={
                        r.normalised?.percentile == null ? t('competition.results.noPercentile') : undefined
                      }
                    >
                      {fmtNumber(r.normalised?.percentile, 0)}
                    </td>
                    <td className="px-2 py-2">
                      <ResultVerificationBadge state={r.verification} />
                      <span className="block text-xs text-ink-muted">
                        {t('competition.results.weight', { percent: Math.round(r.weight * 100) })}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <EvidenceCell r={r} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function EvidenceCell({ r }: { r: CompetitionResult }) {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const attach = useMutation({
    mutationFn: async (f: File) =>
      client.competitions.results.attachEvidence(r.id, {
        fileName: f.name,
        mimeType: f.type,
        dataBase64: await fileToBase64(f),
      }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('competition.results.attached') });
      await qc.invalidateQueries({ queryKey: ['competitions', 'results'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const view = async () => {
    const bytes = await client.competitions.results.evidence(r.id);
    const url = URL.createObjectURL(new Blob([bytes]));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const open = r.verification === 'unverified' || r.verification === 'evidence_attached';
  return (
    <div className="flex gap-1">
      {r.hasEvidence && (
        <Button size="sm" variant="ghost" onClick={() => void view()}>
          {t('competition.results.view')}
        </Button>
      )}
      {open && can('competitions.manage') !== undefined && (
        <>
          <Button size="sm" variant="ghost" loading={attach.isPending} onClick={() => file.current?.click()}>
            {t('competition.results.attach')}
          </Button>
          <input
            ref={file}
            type="file"
            accept={EVIDENCE_TYPES}
            className="sr-only"
            tabIndex={-1}
            aria-label={t('competition.results.attach')}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              if (f.size > EVIDENCE_MAX_BYTES)
                toast({ tone: 'error', message: t('assessment.verify.tooLarge') });
              else attach.mutate(f);
            }}
          />
        </>
      )}
    </div>
  );
}
