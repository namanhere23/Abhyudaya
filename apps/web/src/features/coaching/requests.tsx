import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { CoachRequest, CoachRequestStatus } from '@khel/api-client';
import { COACH_REQUEST_TYPES, type CoachRequestType } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextAreaField } from '../registry/form';
import { pick, problemFields, useLang } from '../registry/shared';

/** Coach requests, with the decision deadline; managers decide with a reason (FR-COA-06). */
export function RequestList({ coachId, status }: { coachId?: string; status?: CoachRequestStatus }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const [deciding, setDeciding] = useState<CoachRequest | null>(null);
  const q = useQuery({
    queryKey: ['coaching', 'requests', status ?? 'all'],
    queryFn: () => client.coaching.requests.list({ status }),
  });
  const manager = can('coach_dev.manage') !== undefined;
  if (q.isPending) return <Skeleton className="h-32" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const rows = coachId ? q.data.filter((r) => r.coachId === coachId) : q.data;
  if (!rows.length) return <EmptyState>{t('coaching.requests.empty')}</EmptyState>;
  return (
    <>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => (
          <li key={r.id}>
            <Card className="flex flex-wrap items-start justify-between gap-3 px-4 py-3" data-request={r.id}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {t(`coaching.request.type.${r.type}`)}
                  {!coachId && (
                    <>
                      {' · '}
                      <Link
                        className="text-action underline-offset-2 hover:underline"
                        to={`/coaches/${r.coachId}/development`}
                      >
                        {pick(lang, r.coachNameEn, r.coachNameHi)}
                      </Link>
                    </>
                  )}
                </p>
                <p className="text-sm">{r.justification}</p>
                <p className="text-xs text-ink-muted">{fmtDate(r.createdAt)}</p>
                {r.decisionReason && (
                  <p className="mt-1 text-sm text-ink-muted">
                    {t('coaching.requests.outcome', {
                      decision: t(`coaching.request.status.${r.status}`),
                      name: r.decidedByName ?? '—',
                      reason: r.decisionReason,
                    })}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <Badge tone={r.status === 'submitted' ? 'action' : 'neutral'}>
                  {t(`coaching.request.status.${r.status}`)}
                </Badge>
                {r.status === 'submitted' && (
                  <span
                    className={`text-xs tabular ${r.overdue ? 'font-semibold text-danger' : 'text-ink-muted'}`}
                  >
                    {r.overdue
                      ? t('coaching.requests.overdue')
                      : t('coaching.requests.due', { date: fmtDate(r.dueAt) })}
                  </span>
                )}
                {manager && r.status === 'submitted' && (
                  <Button size="sm" variant="secondary" onClick={() => setDeciding(r)}>
                    {t('coaching.requests.decide')}
                  </Button>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>
      {deciding && <DecideDialog request={deciding} onClose={() => setDeciding(null)} />}
    </>
  );
}

function DecideDialog({ request, onClose }: { request: CoachRequest; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: () => client.coaching.requests.decide(request.id, { decision, reason: reason.trim() }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('coaching.requests.decided') });
      await qc.invalidateQueries({ queryKey: ['coaching', 'requests'] });
      onClose();
    },
  });
  const errors = save.isError ? problemFields(save.error) : {};
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('coaching.requests.decide')}
      description={request.justification}
      footer={
        <Button loading={save.isPending} disabled={reason.trim().length < 5} onClick={() => save.mutate()}>
          {t('coaching.requests.decide')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <SelectField
          label={t('coaching.requests.decision')}
          value={decision}
          onChange={(v) => setDecision(v as 'approved' | 'rejected')}
          options={(['approved', 'rejected'] as const).map((d) => ({
            value: d,
            label: t(`coaching.request.status.${d}`),
          }))}
        />
        <TextAreaField
          label={t('coaching.requests.reason')}
          hint={t('coaching.requests.reasonHint')}
          value={reason}
          onChange={setReason}
          error={
            errors.reason ?? (save.isError && !Object.keys(errors).length ? save.error.message : undefined)
          }
        />
      </div>
    </Dialog>
  );
}

/** A coach asks for equipment, an assistant or training; it goes to their district officer. */
export function NewRequestDialog({ coachId, onClose }: { coachId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [type, setType] = useState<CoachRequestType>('equipment');
  const [justification, setJustification] = useState('');
  const save = useMutation({
    mutationFn: () => client.coaching.requests.create(coachId, { type, justification: justification.trim() }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('coaching.requests.sent') });
      await qc.invalidateQueries({ queryKey: ['coaching', 'requests'] });
      onClose();
    },
  });
  const errors = save.isError ? problemFields(save.error) : {};
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('coaching.requests.new')}
      footer={
        <Button
          loading={save.isPending}
          disabled={justification.trim().length < 10}
          onClick={() => save.mutate()}
        >
          {t('coaching.requests.send')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <SelectField
          label={t('coaching.requests.typeLabel')}
          value={type}
          onChange={(v) => setType(v as CoachRequestType)}
          options={COACH_REQUEST_TYPES.map((x) => ({ value: x, label: t(`coaching.request.type.${x}`) }))}
        />
        <TextAreaField
          label={t('coaching.requests.justification')}
          hint={t('coaching.requests.justificationHint')}
          value={justification}
          onChange={setJustification}
          error={errors.justification}
        />
      </div>
    </Dialog>
  );
}
