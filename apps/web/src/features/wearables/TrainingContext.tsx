import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDateIST } from '@khel/core';
import { useSession } from '../../lib/session';
import { Button } from '../../components/ui/Button';

export function TrainingContext({ id, date }: { id: string; date: string }) {
  const { me, client, can } = useSession(),
    { t, i18n } = useTranslation(),
    L = (s: string) => t('wearable.' + s);
  const context = useQuery({
    queryKey: ['wearables', me?.user.id, me?.position.id, id, date, 'context'],
    queryFn: () => client.wearables.context(id, date),
    gcTime: 0,
    retry: false,
  });
  const review = useMutation({
    mutationFn: (pending: boolean) => client.wearables.review(id, pending),
    onSuccess: () => context.refetch(),
  });
  const pdf = useMutation({
    mutationFn: async () => {
      const bytes = await client.wearables.pdf(id, date, i18n.language === 'hi' ? 'hi' : 'en');
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'tracker-report.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const data = context.data;
  return (
    <section className="grid gap-3 rounded-xl border p-4">
      {(context.isError || pdf.isError || review.isError) && <p role="alert">{L('error')}</p>}
      {data && (
        <>
          <details>
            <summary>
              {L('sessions')} ({data.sessions.length})
            </summary>
            <ul>
              {data.sessions.map((s, i) => (
                <li key={i}>
                  {formatDateIST(s.date)} · {s.minutes} {L('min')} · {s.load} AU ·{' '}
                  {L(s.individual ? 'reported' : 'squadEstimate')}
                </li>
              ))}
            </ul>
          </details>
          <details>
            <summary>
              {L('tests')} ({data.assessments.length})
            </summary>
            <ul>
              {data.assessments.map((r, i) => (
                <li key={i}>
                  {formatDateIST(r.date)} · {r.code} · {r.value ?? '—'} {r.unit} · {r.method}
                </li>
              ))}
            </ul>
          </details>
          {data.reviewPending && <p role="status">{L('reviewText')}</p>}
          {me?.position.role === 'coach' && (
            <Button disabled={review.isPending} onClick={() => review.mutate(!data.reviewPending)}>
              {L(data.reviewPending ? 'finishReview' : 'startReview')}
            </Button>
          )}
        </>
      )}
      {can('wearables.self') && (
        <Button disabled={pdf.isPending} onClick={() => pdf.mutate()}>
          {L('pdf')}
        </Button>
      )}
    </section>
  );
}
