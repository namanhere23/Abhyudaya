import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Input, Select, Textarea } from '../../components/ui/fields';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtDateTime, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { problemFields, saveBytes, useLang } from '../registry/shared';
import { errText } from './reports-shared';

const MIME = {
  csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;

/** Watermarked exports within scope; large athlete exports wait for Directorate approval (P17). */
export function ExportsTab() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [dataset, setDataset] = useState<'athletes' | 'results'>('athletes');
  const [format, setFormat] = useState<'csv' | 'xlsx'>('xlsx');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['exports', 'mine'], queryFn: () => client.dashboards.exports.mine() });
  const request = useMutation({
    mutationFn: () =>
      client.dashboards.exports.request({
        dataset,
        format,
        filters: dataset === 'results' ? { from: from || undefined, to: to || undefined } : {},
        reason: reason.trim() || undefined,
        lang,
      }),
    onSuccess: async (r) => {
      setReason('');
      await qc.invalidateQueries({ queryKey: ['exports'] });
      toast({
        message: t(r.status === 'pending' ? 'dash.export.pending' : 'reportCentre.export.requested'),
        tone: 'success',
      });
    },
  });
  const download = useMutation({
    mutationFn: async (x: { id: string; dataset: string; format: string }) => {
      const bytes = await client.dashboards.exports.file(x.id);
      const fmt = x.format === 'csv' ? 'csv' : 'xlsx';
      saveBytes(bytes, `${x.dataset}.${fmt}`, MIME[fmt]);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['exports', 'mine'] }),
    onError: (e) => toast({ message: errText(e), tone: 'error' }),
  });
  const errors = problemFields(request.error);
  return (
    <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card>
        <CardHeader title={t('reportCentre.export.new')} description={t('reportCentre.export.note')} />
        <CardBody className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('reportCentre.export.dataset')}>
              {({ id }) => (
                <Select
                  id={id}
                  value={dataset}
                  onChange={(e) => setDataset(e.target.value as 'athletes' | 'results')}
                >
                  <option value="athletes">{t('exports.dataset.athletes')}</option>
                  <option value="results">{t('exports.dataset.results')}</option>
                </Select>
              )}
            </Field>
            <Field label={t('reportCentre.export.format')}>
              {({ id }) => (
                <Select id={id} value={format} onChange={(e) => setFormat(e.target.value as 'csv' | 'xlsx')}>
                  <option value="xlsx">{t('reportCentre.export.xlsx')}</option>
                  <option value="csv">{t('reportCentre.export.csv')}</option>
                </Select>
              )}
            </Field>
          </div>
          {dataset === 'results' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('reportCentre.export.from')}>
                {({ id }) => (
                  <Input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                )}
              </Field>
              <Field label={t('reportCentre.export.to')}>
                {({ id }) => <Input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}
              </Field>
            </div>
          )}
          <Field
            label={t('reportCentre.export.reason')}
            hint={t('reportCentre.export.reasonHint')}
            error={errors.reason}
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
          {request.isError && !errors.reason && (
            <p role="alert" className="text-sm text-danger">
              {errText(request.error)}
            </p>
          )}
          <Button className="self-start" loading={request.isPending} onClick={() => request.mutate()}>
            {t('reportCentre.export.request')}
          </Button>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t('reportCentre.tabs.exports')} />
        {q.isPending ? (
          <Skeleton className="m-4 h-24" />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : !q.data.length ? (
          <p className="px-4 py-3 text-sm text-ink-muted sm:px-5">{t('reportCentre.export.none')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {q.data.map((x) => (
              <li
                key={x.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm sm:px-5"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {t(`exports.dataset.${x.dataset}`)}, {x.format.toUpperCase()},{' '}
                    {t('reportCentre.export.rows')}: {fmtNumber(x.rowCount)}
                  </p>
                  <p className="text-ink-muted">
                    {t(`reportCentre.export.status.${x.status}`)}, {fmtDateTime(x.createdAt)}
                    {x.decisionNote && `: ${x.decisionNote}`}
                  </p>
                </div>
                {(x.status === 'approved' || x.status === 'ready') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Download aria-hidden className="size-4" />}
                    onClick={() => download.mutate(x)}
                  >
                    {t('reportCentre.download')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export function ApprovalsTab() {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const q = useQuery({
    queryKey: ['exports', 'pending'],
    queryFn: () => client.dashboards.exports.pending(),
  });
  const decide = useMutation({
    mutationFn: (x: { id: string; decision: 'approve' | 'reject' }) =>
      client.dashboards.exports.decide(x.id, {
        decision: x.decision,
        note: notes[x.id]?.trim() || undefined,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['exports'] });
      toast({ message: t('reportCentre.approvals.done'), tone: 'success' });
    },
    onError: (e) => toast({ message: errText(e), tone: 'error' }),
  });
  if (q.isPending) return <Skeleton className="mt-4 h-48" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data.length) return <EmptyState className="mt-4" title={t('reportCentre.approvals.none')} />;
  return (
    <ul className="mt-4 flex flex-col gap-3">
      {q.data.map((x) => (
        <li key={x.id}>
          <Card aria-label={`${t(`exports.dataset.${x.dataset}`)}: ${x.userName ?? ''}`}>
            <CardBody className="flex flex-col gap-3">
              <div>
                <p className="font-medium">
                  {t(`exports.dataset.${x.dataset}`)}, {x.format.toUpperCase()},{' '}
                  {t('reportCentre.export.rows')}: {fmtNumber(x.rowCount)}
                </p>
                <p className="text-sm text-ink-muted">
                  {t('reportCentre.approvals.requestedBy')}:{' '}
                  {[x.userName, x.positionTitle].filter(Boolean).join(', ')}, {fmtDateTime(x.createdAt)}
                </p>
                {x.reason && <p className="mt-1 text-sm">{x.reason}</p>}
              </div>
              <Field label={t('reportCentre.approvals.note')}>
                {({ id }) => (
                  <Input
                    id={id}
                    value={notes[x.id] ?? ''}
                    maxLength={500}
                    onChange={(e) => setNotes((n) => ({ ...n, [x.id]: e.target.value }))}
                  />
                )}
              </Field>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  loading={decide.isPending && decide.variables?.id === x.id}
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: x.id, decision: 'approve' })}
                >
                  {t('reportCentre.approvals.approve')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ id: x.id, decision: 'reject' })}
                >
                  {t('reportCentre.approvals.reject')}
                </Button>
              </div>
            </CardBody>
          </Card>
        </li>
      ))}
    </ul>
  );
}
