import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { uuidv7, type ReviewResponseInput, type SelectionRubric } from '@khel/core';
import { Sparkles, Download, RefreshCw } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Field, Select, Textarea } from '../../../components/ui/fields';
import { ErrorState, Skeleton } from '../../../components/ui/states';
import { useSession } from '../../../lib/session';
import { fmtDate, fmtDateTime } from '../../../lib/format';
import { saveBytes } from '../shared';
import { RubricEditor } from './RubricEditor';
import { ReviewFindings } from './ReviewFindings';
import { ScenarioWorkbench } from './ScenarioWorkbench';

/** Sensitive review state is remounted on account/position changes and never persisted offline. */
export function StressTestPanel({ selectionId }: { selectionId: string }) {
  const { me, status, expired } = useSession();
  if (status !== 'ready' || expired || !me) return <Skeleton className="h-40" />;
  const identity = `${me.user.id}/${me.position.id}/${me.position.scopeId ?? ''}`;
  return <ReviewWorkspace key={`${identity}/${selectionId}`} selectionId={selectionId} identity={identity} />;
}

function ReviewWorkspace({ selectionId, identity }: { selectionId: string; identity: string }) {
  const { t, i18n } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const lang = i18n.language.startsWith('hi') ? 'hi' : 'en';
  // Existing selection mutations invalidate this prefix, so evidence changes refresh stale status too.
  const key = ['selections', 'stress-test', identity, selectionId] as const;
  const [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const setup = useQuery({
    queryKey: [...key, 'setup'],
    queryFn: () => client.selections.reviewSetup(selectionId),
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
  });
  const runId = selected ?? setup.data?.runs[0]?.id ?? null;
  const run = useQuery({
    queryKey: [...key, 'run', runId],
    queryFn: () => client.selections.reviewRun(selectionId, runId!),
    enabled: !!runId,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: (q) => (q.state.data?.status === 'running' ? 2000 : false),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const approve = useMutation({
    mutationFn: ({ rubric, reason: why }: { rubric: SelectionRubric; reason: string }) =>
      client.selections.approveRubric(selectionId, {
        rubric,
        reason: why,
        expectedRevision: setup.data!.revision,
      }),
    onSuccess: refresh,
  });
  const start = useMutation({
    mutationFn: () => client.selections.runReview(selectionId, { lang, requestId: uuidv7() }),
    onSuccess: async (result) => {
      setSelected(result.id);
      await refresh();
    },
  });
  const respond = useMutation({
    mutationFn: (body: ReviewResponseInput) => client.selections.respondReview(selectionId, runId!, body),
    onSuccess: refresh,
  });
  const close = useMutation({
    mutationFn: () => client.selections.closeReview(selectionId, runId!, { reason: reason.trim() }),
    onSuccess: refresh,
  });
  const download = useMutation({
    mutationFn: async () => {
      const data = await client.selections.reviewExport(selectionId, runId!);
      saveBytes(data, `selection-review-${runId}.json`, 'application/json');
    },
  });
  if (setup.isPending) return <Skeleton className="h-64" />;
  if (setup.isError) return <ErrorState error={setup.error} onRetry={() => void setup.refetch()} />;
  const s = setup.data;
  const r = run.data;
  const disabled = !s.enabled || !s.open || !!r?.stale || r?.status !== 'completed' || !!r?.reviewedAt;
  return (
    <section
      aria-label={t('selectionReview.title')}
      className="flex flex-col gap-5 rounded-lg border border-action/30 bg-sunken p-3 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <Sparkles aria-hidden className="size-5 text-action" />
            {t('selectionReview.title')}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">{t('selectionReview.intro')}</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={<RefreshCw aria-hidden size={15} />}
          onClick={() => void refresh()}
        >
          {t('selectionReview.refresh')}
        </Button>
      </div>
      {!s.enabled && (
        <p role="status" className="rounded-md border border-line bg-surface p-3 text-sm">
          {t('selectionReview.disabled')}
        </p>
      )}
      {!s.open && (
        <p role="status" className="text-sm text-ink-muted">
          {t('selectionReview.closed')}
        </p>
      )}
      <RubricEditor
        key={`${s.revision}/${s.rubric?.version ?? 0}`}
        setup={s}
        busy={approve.isPending}
        error={approve.error}
        onApprove={(rubric, why) => approve.mutate({ rubric, reason: why })}
      />
      <Card>
        <CardHeader title={t('selectionReview.runTitle')} description={t('selectionReview.runIntro')} />
        <CardBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <Button
              className="w-full xl:w-auto xl:shrink-0"
              icon={<Sparkles aria-hidden size={17} />}
              loading={start.isPending}
              disabled={!s.enabled || !s.open || !s.rubric || r?.status === 'running'}
              onClick={() => start.mutate()}
            >
              {start.isPending ? t('selectionReview.running') : t('selectionReview.run')}
            </Button>
            {!!s.runs.length && (
              <Field label={t('selectionReview.chooseRun')} className="w-full min-w-0 xl:flex-1">
                {({ id }) => (
                  <Select
                    id={id}
                    value={runId ?? ''}
                    onChange={(e) => {
                      setSelected(e.target.value);
                      setReason('');
                    }}
                  >
                    {s.runs.map((item) => (
                      <option key={item.id} value={item.id}>
                        {t('selectionReview.historyLabel', {
                          date: fmtDateTime(item.createdAt),
                          status: t(`selectionReview.status.${item.status}`),
                          lang: item.lang.toUpperCase(),
                        })}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </div>
          {!s.rubric && <p className="text-sm text-ink-muted">{t('selectionReview.waitingRubric')}</p>}
          {start.error && <ErrorState error={start.error} />}
          {!runId && <p className="text-sm text-ink-muted">{t('selectionReview.noRun')}</p>}
          {runId && run.isPending && <Skeleton className="h-32" />}
          {run.isError && <ErrorState error={run.error} onRetry={() => void run.refetch()} />}
          {r?.status === 'running' && (
            <p role="status" className="text-sm">
              {t('selectionReview.running')}
            </p>
          )}
          {r?.status === 'failed' && (
            <p role="alert" className="text-sm text-danger">
              {t('selectionReview.failed')}
            </p>
          )}
        </CardBody>
      </Card>
      {r && !run.isError && r.status === 'completed' && (
        <>
          {r.stale && (
            <p
              role="alert"
              className="rounded-md border border-line-strong bg-surface p-4 text-sm font-medium"
            >
              {t('selectionReview.stale')}
            </p>
          )}
          <ReviewFindings
            key={r.id}
            run={r}
            disabled={disabled}
            busy={respond.isPending}
            onRespond={(body) => respond.mutate(body)}
          />
          {respond.error && <ErrorState error={respond.error} />}
          {respond.isSuccess && (
            <p role="status" className="text-sm text-action">
              {t('selectionReview.responseSaved')}
            </p>
          )}
          <ScenarioWorkbench key={`scenario-${r.id}`} selectionId={selectionId} run={r} disabled={disabled} />
          <Card>
            <CardHeader
              title={t('selectionReview.closeTitle')}
              description={t('selectionReview.closeIntro')}
            />
            <CardBody className="flex flex-col gap-3">
              {r.reviewedAt ? (
                <div>
                  <p className="font-medium text-action">
                    {t('selectionReview.reviewed', { date: fmtDate(r.reviewedAt) })}
                  </p>
                  <p className="mt-1 text-sm">{r.reviewedReason}</p>
                </div>
              ) : (
                s.canManage && (
                  <form
                    className="flex flex-col gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!disabled && reason.trim().length >= 5) close.mutate();
                    }}
                  >
                    <Field label={t('selectionReview.reason')} required>
                      {({ id }) => (
                        <Textarea
                          id={id}
                          value={reason}
                          minLength={5}
                          maxLength={1000}
                          required
                          disabled={disabled || close.isPending}
                          onChange={(e) => setReason(e.target.value)}
                        />
                      )}
                    </Field>
                    <Button
                      type="submit"
                      className="self-start"
                      disabled={disabled || reason.trim().length < 5}
                      loading={close.isPending}
                    >
                      {t('selectionReview.closeReview')}
                    </Button>
                  </form>
                )
              )}
              {close.error && <ErrorState error={close.error} />}
              <Button
                variant="secondary"
                className="self-start"
                icon={<Download aria-hidden size={16} />}
                loading={download.isPending}
                onClick={() => download.mutate()}
              >
                {t('selectionReview.download')}
              </Button>
              {download.error && <ErrorState error={download.error} />}
            </CardBody>
          </Card>
        </>
      )}
    </section>
  );
}
