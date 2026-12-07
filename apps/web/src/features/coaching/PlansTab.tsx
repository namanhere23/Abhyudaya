import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PLAN_ACTION_TYPES, type PlanActionType } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextField } from '../registry/form';
import { todayIso } from '../registry/shared';
import { NewRequestDialog, RequestList } from './requests';

/** Development plans agreed after a review (FR-COA-04) and the coach's requests (FR-COA-06). */
export function PlansTab({ coachId, own }: { coachId: string; own: boolean }) {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [planning, setPlanning] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const manager = can('coach_dev.manage') !== undefined;
  const q = useQuery({
    queryKey: ['coaching', 'plans', coachId],
    queryFn: () => client.coaching.plans.list(coachId),
  });
  const update = useMutation({
    mutationFn: (v: { id: string; status: 'done' | 'cancelled' }) =>
      client.coaching.plans.updateAction(v.id, v.status),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('coaching.plans.updated') });
      await qc.invalidateQueries({ queryKey: ['coaching', 'plans', coachId] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader
          title={t('coaching.plans.title')}
          actions={
            manager && (
              <Button size="sm" onClick={() => setPlanning(true)}>
                {t('coaching.plans.new')}
              </Button>
            )
          }
        />
        <CardBody>
          {q.isPending ? (
            <Skeleton className="h-32" />
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : !q.data.length ? (
            <EmptyState>{t('coaching.plans.empty')}</EmptyState>
          ) : (
            <ul className="flex flex-col gap-4">
              {q.data.map((p) => (
                <li key={p.id} data-plan={p.id} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">
                      {t('coaching.review.period', { date: fmtDate(p.reviewPeriodEnd) })}
                    </h3>
                    <Badge tone={p.status === 'completed' ? 'neutral' : 'action'}>
                      {t(`coaching.plans.status.${p.status}`)}
                    </Badge>
                    {p.agreedOn && (
                      <span className="text-xs text-ink-muted">
                        {t('coaching.plans.agreedOn', { date: fmtDate(p.agreedOn) })}
                      </span>
                    )}
                  </div>
                  <ul className="flex flex-col gap-2">
                    {p.actions.map((a) => (
                      <li
                        key={a.id}
                        data-action={a.id}
                        className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-2 text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <p>
                            <span className="font-medium">{t(`coaching.plans.actionType.${a.type}`)}</span>
                            {': '}
                            {a.description}
                          </p>
                          <p className="text-xs text-ink-muted">
                            {a.ownerName && `${t('coaching.plans.owner', { name: a.ownerName })} · `}
                            {a.overdue ? (
                              <span className="font-semibold text-danger">{t('coaching.plans.overdue')}</span>
                            ) : (
                              t('coaching.plans.due', { date: fmtDate(a.dueOn) })
                            )}
                          </p>
                        </div>
                        {a.status === 'open' ? (
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={update.isPending && update.variables?.id === a.id}
                              onClick={() => update.mutate({ id: a.id, status: 'done' })}
                            >
                              {t('coaching.plans.markDone')}
                            </Button>
                            {manager && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => update.mutate({ id: a.id, status: 'cancelled' })}
                              >
                                {t('coaching.plans.cancelAction')}
                              </Button>
                            )}
                          </div>
                        ) : (
                          <Badge>{t(`coaching.plans.actionStatus.${a.status}`)}</Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader
          title={t('coaching.requests.title')}
          actions={
            own && (
              <Button size="sm" variant="secondary" onClick={() => setRequesting(true)}>
                {t('coaching.requests.new')}
              </Button>
            )
          }
        />
        <CardBody>
          <RequestList coachId={coachId} />
        </CardBody>
      </Card>
      {planning && <PlanDialog coachId={coachId} onClose={() => setPlanning(false)} />}
      {requesting && <NewRequestDialog coachId={coachId} onClose={() => setRequesting(false)} />}
    </div>
  );
}

interface Draft {
  type: PlanActionType;
  description: string;
  dueOn: string;
}

function PlanDialog({ coachId, onClose }: { coachId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const review = useQuery({
    queryKey: ['coaching', 'review', coachId],
    queryFn: () => client.coaching.review(coachId),
  });
  const periods = [...new Set((review.data?.periods ?? []).map((p) => p.periodEnd))];
  const [period, setPeriod] = useState('');
  const [actions, setActions] = useState<Draft[]>([{ type: 'course', description: '', dueOn: '' }]);
  const reviewPeriodEnd = period || periods[0] || todayIso();
  const ready = actions.every((a) => a.description.trim().length >= 3 && a.dueOn);
  const save = useMutation({
    mutationFn: () =>
      client.coaching.plans.create(coachId, {
        reviewPeriodEnd,
        actions: actions.map((a) => ({ ...a, description: a.description.trim() })),
      }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('coaching.plans.saved') });
      await qc.invalidateQueries({ queryKey: ['coaching', 'plans', coachId] });
      onClose();
    },
  });
  const set = (i: number, patch: Partial<Draft>) =>
    setActions((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && onClose()}
      title={t('coaching.plans.new')}
      footer={
        <Button loading={save.isPending} disabled={!ready} onClick={() => save.mutate()}>
          {t('coaching.plans.form.save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {periods.length ? (
          <SelectField
            label={t('coaching.plans.form.period')}
            value={reviewPeriodEnd}
            onChange={setPeriod}
            options={periods.map((p) => ({ value: p, label: fmtDate(p) }))}
          />
        ) : (
          <TextField
            type="date"
            label={t('coaching.plans.form.period')}
            value={reviewPeriodEnd}
            onChange={setPeriod}
          />
        )}
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-medium">{t('coaching.plans.form.actions')}</legend>
          {actions.map((a, i) => (
            <div
              key={i}
              className="grid gap-2 border-b border-line pb-3 sm:grid-cols-[10rem_1fr_10rem_auto] sm:items-end"
            >
              <SelectField
                label={t('coaching.plans.form.type')}
                value={a.type}
                onChange={(v) => set(i, { type: v as PlanActionType })}
                options={PLAN_ACTION_TYPES.map((x) => ({
                  value: x,
                  label: t(`coaching.plans.actionType.${x}`),
                }))}
              />
              <TextField
                label={t('coaching.plans.form.description')}
                value={a.description}
                onChange={(v) => set(i, { description: v })}
              />
              <TextField
                type="date"
                label={t('coaching.plans.form.dueOn')}
                value={a.dueOn}
                onChange={(v) => set(i, { dueOn: v })}
              />
              <Button
                size="sm"
                variant="ghost"
                disabled={actions.length === 1}
                onClick={() => setActions((xs) => xs.filter((_, j) => j !== i))}
              >
                {t('coaching.plans.form.remove')}
              </Button>
            </div>
          ))}
          <div>
            <Button
              size="sm"
              variant="secondary"
              disabled={actions.length >= 20}
              onClick={() => setActions((xs) => [...xs, { type: 'course', description: '', dueOn: '' }])}
            >
              {t('coaching.plans.form.addAction')}
            </Button>
          </div>
        </fieldset>
        {save.isError && <p className="text-sm text-danger">{save.error.message}</p>}
      </div>
    </Dialog>
  );
}
