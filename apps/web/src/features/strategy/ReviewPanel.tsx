import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../lib/session';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/states';
export function ReviewPanel({ revisionId }: { revisionId?: string }) {
  const { client, me, can } = useSession(),
    { t, i18n } = useTranslation(),
    qc = useQueryClient(),
    L = (k: string) => t('strategy.' + k);
  const [id, select] = useState(''),
    [reason, setReason] = useState(''),
    [due, setDue] = useState('');
  const navigate = useNavigate(),
    athlete = useMutation({
      mutationFn: (id: string) => client.strategy.athlete(id),
      onSuccess: ({ athleteId }) => void navigate('/athletes/' + athleteId),
    });
  const key = ['strategy-review', me?.position.id],
    list = useQuery({ queryKey: key, queryFn: () => client.strategy.reviews() });
  const row = list.data?.find((x) => x.id === id),
    detail = useQuery({ enabled: !!row, queryKey: [...key, id], queryFn: () => client.strategy.review(id) });
  const tasks = useQuery({ queryKey: [...key, 'inbox'], queryFn: () => client.strategy.tasks() });
  const complete = useMutation({
    mutationFn: (taskId: string) => client.strategy.complete(taskId),
    onSuccess: () => void tasks.refetch(),
  });
  const change = useMutation({
    mutationFn: async (mode: 'submit' | 'approve' | 'return' | 'pdf') => {
      if (mode === 'submit') {
        const r = await client.strategy.submit(revisionId!, due);
        select(r.id);
      } else if (mode === 'pdf') {
        const bytes = await client.strategy.pdf(id, i18n.language === 'hi' ? 'hi' : 'en');
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'competition-plan.pdf';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else await client.strategy.decide(id, mode === 'approve', reason);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
  });
  return (
    <section className="grid gap-3 rounded-lg border border-line p-4">
      <h2>{L('review')}</h2>
      {revisionId && (
        <div>
          <label>
            {L('due')} <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>{' '}
          <Button disabled={!due || change.isPending} onClick={() => change.mutate('submit')}>
            {L('submit')}
          </Button>
        </div>
      )}
      <label>
        {L('review')}{' '}
        <select
          value={id}
          onChange={(e) => {
            select(e.target.value);
            setReason('');
          }}
        >
          <option value="">{L('choose')}</option>
          {list.data?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label} · {L(r.state)} · {r.dueOn}
            </option>
          ))}
        </select>
      </label>
      {row && detail.data && (
        <>
          <p>
            {L('target')}: {detail.data.report.target} · {L('allocated')}: {detail.data.report.allocated} ·{' '}
            {L('due')}: {row.dueOn}
          </p>
          {detail.data.stale && <p>{L('stale')}</p>}
          {detail.data.reason && (
            <p>
              {L('reason')} · {detail.data.reason}
            </p>
          )}
          {detail.data.report.categories.map((c, i) => (
            <details key={i}>
              <summary>
                {c.category.ageCategory} · {c.category.sex} · {c.category.source}
              </summary>
              {c.rows.map((r) => (
                <p key={r.subject}>
                  {r.subject} · {r.value} {r.unit} · {r.observedOn} · {L(r.allocated ? 'prepare' : 'reserve')}
                </p>
              ))}
            </details>
          ))}
          {row.canDecide && row.state === 'submitted' && (
            <div>
              <label>
                {L('reason')}{' '}
                <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
              </label>{' '}
              <Button
                disabled={change.isPending || !reason.trim() || detail.data.stale}
                onClick={() => change.mutate('approve')}
              >
                {L('approve')}
              </Button>{' '}
              <Button
                variant="secondary"
                disabled={change.isPending || !reason.trim()}
                onClick={() => change.mutate('return')}
              >
                {L('return')}
              </Button>
            </div>
          )}
          {row.state === 'approved' && !detail.data.stale && can('data.export') && (
            <Button onClick={() => change.mutate('pdf')}>{L('download')}</Button>
          )}
        </>
      )}
      <h3>{L('milestones')}</h3>
      {athlete.isError && <ErrorState error={athlete.error} />}
      {tasks.data?.length === 0 && <p>{L('noTasks')}</p>}
      {tasks.data?.map((task) => (
        <article key={task.id}>
          <strong>
            {task.label} · {task.subject} {task.code}
          </strong>
          <p>
            {L('due')} {task.dueOn} · {task.baseline} {task.unit} ({task.observedOn})
          </p>
          {me?.position.role === 'coach' && (
            <Button variant="secondary" onClick={() => athlete.mutate(task.id)}>
              {L('profile')}
            </Button>
          )}
          {task.followup ? (
            <>
              <p>
                {task.followup.date} · {task.followup.value} {task.unit} · {L('improvement')}{' '}
                {task.followup.improvement} {task.unit}
              </p>
              {task.completed ? (
                <p>{L('completed')}</p>
              ) : (
                <Button disabled={complete.isPending} onClick={() => complete.mutate(task.id)}>
                  {L('attach')}
                </Button>
              )}
            </>
          ) : (
            <p>{L('awaiting')}</p>
          )}
        </article>
      ))}
      {(change.isError || list.isError || detail.isError || tasks.isError || complete.isError) && (
        <ErrorState error={change.error ?? list.error ?? detail.error ?? tasks.error ?? complete.error} />
      )}
    </section>
  );
}
