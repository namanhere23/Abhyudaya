import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type Grievance } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Select, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang, useLookups } from '../registry/shared';

export function DueText({
  dueAt,
  daysLeft,
  overdue,
}: {
  dueAt: string;
  daysLeft: number | null;
  overdue: boolean;
}) {
  const { t } = useTranslation();
  if (overdue) return <span className="font-medium text-danger">{t('privacy.overdue')}</span>;
  return (
    <span className="text-ink-muted">
      {daysLeft !== null
        ? t('privacy.daysLeft', { count: daysLeft })
        : t('privacy.dueOn', { date: fmtDate(dueAt) })}
    </span>
  );
}

/** Grievances in the handler's area, oldest deadline first (FR-ADM-06). */
export function GrievancesPage() {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const [params] = useSearchParams();
  const [status, setStatus] = useState<'open' | 'resolved'>(
    params.get('status') === 'resolved' ? 'resolved' : 'open',
  );
  const [resolving, setResolving] = useState<Grievance | null>(null);
  const list = useQuery({
    queryKey: ['grievances', status],
    queryFn: () => client.governance.grievances.list({ status }),
  });
  const handler = can('grievances.handle') !== undefined;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('grievance.title')} intro={t('grievance.intro')} />
      <ResultBreakdown title={t('pageHighlights.byStage')} labels={list.data?.map((g) => t(`grievance.status.${g.status}`))} />
      <Field label={t('grievance.show')} className="max-w-xs">
        {({ id }) => (
          <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="open">{t('grievance.status.open')}</option>
            <option value="resolved">{t('grievance.status.resolved')}</option>
          </Select>
        )}
      </Field>
      {list.isPending ? (
        <Skeleton className="h-60" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState>{t('grievance.empty')}</EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          {list.data.map((g) => (
            <GrievanceRow
              key={g.id}
              g={g}
              onResolve={handler && g.status === 'open' ? setResolving : undefined}
            />
          ))}
        </div>
      )}
      {resolving && <ResolveDialog g={resolving} onClose={() => setResolving(null)} />}
    </div>
  );
}

function GrievanceRow({ g, onResolve }: { g: Grievance; onResolve?: (g: Grievance) => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const lookups = useLookups();
  const cat = lookups.data?.reasonCodes.grievance_category?.find((c) => c.code === g.category);
  return (
    <Card aria-label={g.ackNumber}>
      <CardHeader
        title={`${g.ackNumber} · ${cat ? pick(lang, cat.labelEn, cat.labelHi) : g.category}`}
        description={`${g.submitterName} · ${fmtDate(g.createdAt)}`}
        actions={
          <>
            <Badge tone={g.status === 'open' ? 'insight' : 'neutral'}>
              {t(`grievance.status.${g.status}`)}
            </Badge>
            {onResolve && (
              <Button size="sm" onClick={() => onResolve(g)}>
                {t('grievance.resolve')}
              </Button>
            )}
          </>
        }
      />
      <CardBody className="flex flex-col gap-2 text-sm">
        <p className="whitespace-pre-line">{g.description}</p>
        <p>
          {g.handlerName && (
            <span className="me-3">
              {t('grievance.handler')}: {g.handlerName}
            </span>
          )}
          {g.status === 'open' && <DueText dueAt={g.dueAt} daysLeft={g.daysLeft} overdue={g.overdue} />}
        </p>
        {g.resolution && <p className="text-ink-muted">{g.resolution}</p>}
      </CardBody>
    </Card>
  );
}

function ResolveDialog({ g, onClose }: { g: Grievance; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const resolve = useMutation({
    mutationFn: () => client.governance.grievances.resolve(g.id, text.trim()),
    onSuccess: async () => {
      toast({ message: t('grievance.resolved'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['grievances'] });
      onClose();
    },
    onError: (err) =>
      setError(err instanceof ApiError ? (err.problem?.detail ?? err.message) : t('errors.networkNotSaved')),
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('grievance.resolveTitle', { ack: g.ackNumber })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={resolve.isPending}
            disabled={text.trim().length < 5}
            onClick={() => resolve.mutate()}
          >
            {t('grievance.resolve')}
          </Button>
        </>
      }
    >
      <Field label={t('grievance.resolution')} error={error} required>
        {({ id, describedBy }) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
    </Dialog>
  );
}
