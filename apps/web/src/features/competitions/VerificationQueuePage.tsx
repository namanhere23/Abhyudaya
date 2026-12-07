import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/fields';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { TextField } from '../registry/form';
import { PageHeader, pick, useLang } from '../registry/shared';
import { fmtPerformance, ResultVerificationBadge } from './shared';

/** Competition results waiting for verification in scope (FR-CMP-03), decided one by one or together. */
export function VerificationQueuePage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState('');
  const q = useQuery({
    queryKey: ['competitions', 'queue'],
    queryFn: () => client.competitions.results.queue(),
  });
  const decide = useMutation({
    mutationFn: (d: 'verified' | 'rejected') =>
      client.competitions.results.verifyMany([...picked], d, note.trim() || undefined),
    onSuccess: async (out) => {
      const skipped = out.results.length - out.verified;
      toast({ tone: 'success', message: t('competition.verification.done', { count: out.verified }) });
      if (skipped)
        toast({ tone: 'info', message: t('competition.verification.skipped', { count: skipped }) });
      setPicked(new Set());
      setNote('');
      await qc.invalidateQueries({ queryKey: ['competitions'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const toggle = (id: string, on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('competition.verification.title')} intro={t('competition.verification.intro')} />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('competition.verification.empty')}</EmptyState>
      ) : (
        <>
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
            <table className="w-full text-sm">
              <thead className="bg-sunken text-xs text-ink-muted">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">
                    <Checkbox
                      label={t('competition.verification.selectAll')}
                      checked={picked.size === q.data.length}
                      onCheckedChange={(v) => setPicked(v ? new Set(q.data.map((r) => r.id)) : new Set())}
                    />
                  </th>
                  <th className="px-3 py-2 text-start font-medium">{t('competition.cols.name')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('competition.results.event')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('competition.results.rank')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('competition.results.performance')}</th>
                  <th className="px-3 py-2 text-start font-medium">
                    {t('competition.results.verification')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {q.data.map((r) => {
                  const name = pick(lang, r.nameEn, r.nameHi);
                  return (
                    <tr key={r.id}>
                      <td className="px-3 py-2">
                        <Checkbox
                          label={<span className="font-medium">{name}</span>}
                          checked={picked.has(r.id)}
                          onCheckedChange={(v) => toggle(r.id, v)}
                        />
                        <span className="ms-7 block text-xs text-ink-muted tabular">{r.humanId}</span>
                      </td>
                      <td className="px-3 py-2">
                        <Link className="underline" to={`/competitions/${r.competitionId}`}>
                          {pick(lang, r.competitionName, r.competitionNameHi)}
                        </Link>
                        <span className="block text-xs text-ink-muted">
                          {fmtDate(r.startOn)} · {t(`competition.level.${r.level}`)}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        {pick(lang, r.eventName, r.eventNameHi)}
                        {r.ageCategory && (
                          <span className="block text-xs text-ink-muted">{r.ageCategory}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-end tabular">{fmtNumber(r.rank)}</td>
                      <td className="px-3 py-2 text-end tabular">{fmtPerformance(r.performance, r.unit)}</td>
                      <td className="px-3 py-2">
                        <ResultVerificationBadge state={r.verification} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="sticky bottom-0 flex flex-wrap items-end gap-2 border-t border-line bg-surface py-3">
            <TextField
              className="min-w-60 flex-1"
              label={t('competition.verification.note')}
              value={note}
              onChange={setNote}
            />
            <Button
              disabled={!picked.size}
              loading={decide.isPending && decide.variables === 'verified'}
              onClick={() => decide.mutate('verified')}
            >
              {t('competition.verification.verify')}
            </Button>
            <Button
              variant="danger"
              disabled={!picked.size}
              loading={decide.isPending && decide.variables === 'rejected'}
              onClick={() => decide.mutate('rejected')}
            >
              {t('competition.verification.reject')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
