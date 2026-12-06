import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { SessionDetail, SessionHistoryEntry } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { TextAreaField } from '../registry/form';
import { pick, useLang } from '../registry/shared';

/** Approval of a late entry (for those who may approve) and the session's change history. */
export function SessionSide({ session }: { session: SessionDetail }) {
  const { t } = useTranslation();
  return (
    <>
      {session.approvalStatus === 'pending' && (
        <Card>
          <CardHeader
            title={t('training.approval.label')}
            description={t('training.approval.pendingIntro')}
          />
          {session.canApprove && (
            <CardBody>
              <Decision session={session} />
            </CardBody>
          )}
        </Card>
      )}
      <Card>
        <CardHeader title={t('training.sessions.history')} />
        <CardBody>
          <History id={session.id} />
        </CardBody>
      </Card>
    </>
  );
}

function Decision({ session }: { session: SessionDetail }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [note, setNote] = useState('');
  const decide = useMutation({
    mutationFn: (d: 'approved' | 'rejected') => client.training.sessions.decide(session.id, d, note.trim()),
    onSuccess: async (r) => {
      toast({
        message: t(`training.approval.${r.approvalStatus === 'approved' ? 'approved' : 'rejected'}`),
        tone: 'success',
      });
      await qc.invalidateQueries({ queryKey: ['training'] });
    },
  });
  return (
    <div className="flex flex-col gap-3">
      <TextAreaField
        label={t('training.approval.note')}
        value={note}
        onChange={(v) => setNote(v)}
        rows={2}
        maxLength={500}
      />
      <div className="flex gap-2">
        <Button
          loading={decide.isPending && decide.variables === 'approved'}
          onClick={() => decide.mutate('approved')}
        >
          {t('training.approval.approve')}
        </Button>
        <Button
          variant="secondary"
          loading={decide.isPending && decide.variables === 'rejected'}
          onClick={() => decide.mutate('rejected')}
        >
          {t('training.approval.reject')}
        </Button>
      </div>
      {decide.isError && (
        <p role="alert" className="text-sm text-danger">
          {decide.error.message}
        </p>
      )}
    </div>
  );
}

const SHOWN_FIELDS = [
  'status',
  'reason',
  'sessionDate',
  'startTime',
  'actualMinutes',
  'squadRpe',
  'typeTags',
  'notes',
  'approvalStatus',
];

function History({ id }: { id: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['training', 'history', id],
    queryFn: () => client.training.sessions.history(id),
  });
  if (q.isPending) return <Skeleton className="h-32" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data.length) return <p className="text-sm text-ink-muted">{t('training.sessions.historyEmpty')}</p>;
  return (
    <ol className="flex flex-col gap-3 text-sm">
      {[...q.data].reverse().map((e, i) => (
        <li key={`${e.at}-${i}`} className="border-b border-line pb-2 last:border-0">
          <p>
            <span className="font-medium">
              {t(`training.history.${e.action}`, { defaultValue: e.action })}
            </span>
            {e.athleteName && ` · ${pick(lang, e.athleteName, e.athleteNameHi)}`}
          </p>
          <p className="text-xs text-ink-muted">
            {fmtDateTime(e.at)}
            {e.actorName && ` · ${t('training.history.by', { name: e.actorName })}`}
          </p>
          <Changes entry={e} />
        </li>
      ))}
    </ol>
  );
}

function Changes({ entry }: { entry: SessionHistoryEntry }) {
  const { t } = useTranslation();
  const before = entry.details.before ?? {};
  const after = entry.details.after ?? {};
  const fmt = (x: unknown) =>
    x === null || x === undefined || x === '' ? '—' : Array.isArray(x) ? x.join(', ') : String(x);
  const rows = SHOWN_FIELDS.filter((f) => f in after && fmt(before[f]) !== fmt(after[f]));
  if (!rows.length && !entry.details.note) return null;
  return (
    <ul className="mt-1 text-xs">
      {rows.map((f) => (
        <li key={f} className="tabular">
          {t('training.history.change', {
            field: t(`training.history.fields.${f}`),
            from: f === 'status' && before[f] ? t(`training.status.${String(before[f])}`) : fmt(before[f]),
            to: f === 'status' ? t(`training.status.${String(after[f])}`) : fmt(after[f]),
          })}
        </li>
      ))}
      {entry.details.note && <li>“{entry.details.note}”</li>}
    </ul>
  );
}
