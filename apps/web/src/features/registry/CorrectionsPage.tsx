import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type CorrectionStatus, type ProfileCorrection } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Field, Select, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from './shared';

const STATUSES: CorrectionStatus[] = ['pending', 'approved', 'rejected'];
const TONE = { pending: 'insight', approved: 'action', rejected: 'neutral' } as const;

/** A correction's value as people read it: dates as DD-MM-YYYY, sex by its label. */
export function useCorrectionValue() {
  const { t } = useTranslation();
  return (field: string, v: string | null) =>
    v === null ? '—' : field === 'date_of_birth' ? fmtDate(v) : field === 'sex' ? t(`sex.${v}`) : v;
}

const problem = (err: unknown, fallback: string) =>
  err instanceof ApiError ? (err.problem?.detail ?? err.message) : fallback;

/** The institution head's queue of profile corrections asked for by athletes and guardians (FR-REG-10). */
export function CorrectionsPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const show = useCorrectionValue();
  const [status, setStatus] = useState<CorrectionStatus>('pending');
  const [rejecting, setRejecting] = useState<ProfileCorrection | null>(null);
  const [reason, setReason] = useState('');
  const list = useQuery({
    queryKey: ['corrections', status],
    queryFn: () => client.registry.corrections.list({ status }),
  });
  const decide = useMutation({
    mutationFn: (v: { id: string; approve: boolean; reason?: string }) =>
      client.registry.corrections.decide(v.id, v.approve, v.reason),
    onSuccess: async (r) => {
      toast({
        message: t(r.status === 'approved' ? 'corrections.approved' : 'corrections.rejected'),
        tone: 'success',
      });
      setRejecting(null);
      setReason('');
      await qc.invalidateQueries({ queryKey: ['corrections'] });
    },
    onError: (err) =>
      toast({
        message:
          err instanceof ApiError && err.problem?.code === 'stale_correction'
            ? t('corrections.stale')
            : problem(err, t('errors.networkNotSaved')),
        tone: 'error',
      }),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('corrections.title')}
        intro={t('corrections.intro')}
        actions={
          <Select
            aria-label={t('corrections.show')}
            value={status}
            onChange={(e) => setStatus(e.target.value as CorrectionStatus)}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`corrections.status.${s}`)}
              </option>
            ))}
          </Select>
        }
      />
      {list.isPending ? (
        <Skeleton className="h-40" />
      ) : list.isError ? (
        <ErrorState onRetry={() => void list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState title={t('corrections.empty')} />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {list.data.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 text-sm">
                  <Link to={`/athletes/${c.athleteId}`} className="font-medium hover:underline">
                    {pick(lang, c.athleteName, c.athleteNameHi)}
                  </Link>{' '}
                  <span className="text-ink-muted tabular">{c.athleteHumanId}</span>
                  <p className="mt-1">
                    <span className="text-ink-muted">{t(`corrections.fields.${c.field}`)}: </span>
                    <span className="line-through decoration-ink-subtle">{show(c.field, c.oldValue)}</span>
                    {' → '}
                    <span className="font-medium">{show(c.field, c.newValue)}</span>
                  </p>
                  <p className="text-ink-muted">
                    {t('corrections.requested')} {fmtDate(c.createdAt)}
                    {c.decisionReason && ` · ${c.decisionReason}`}
                  </p>
                </div>
                {c.status === 'pending' ? (
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => setRejecting(c)} disabled={decide.isPending}>
                      {t('corrections.reject')}
                    </Button>
                    <Button
                      onClick={() => decide.mutate({ id: c.id, approve: true })}
                      loading={decide.isPending && decide.variables?.id === c.id && decide.variables.approve}
                    >
                      {t('corrections.approve')}
                    </Button>
                  </div>
                ) : (
                  <Badge tone={TONE[c.status]}>{t(`corrections.status.${c.status}`)}</Badge>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {rejecting && (
        <Dialog
          open
          size="sm"
          onOpenChange={(o) => !o && setRejecting(null)}
          title={t('corrections.rejectTitle')}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRejecting(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                disabled={!reason.trim()}
                loading={decide.isPending}
                onClick={() => decide.mutate({ id: rejecting.id, approve: false, reason: reason.trim() })}
              >
                {t('corrections.reject')}
              </Button>
            </>
          }
        >
          <Field label={t('corrections.reason')} hint={t('corrections.rejectHint')} required>
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
        </Dialog>
      )}
    </div>
  );
}
