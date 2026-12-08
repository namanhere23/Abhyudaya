import { useRef } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { uuidv7, formatDateTimeIST } from '@khel/core';
import type { StrategyAnalysis } from '@khel/api-client';
import { useSession } from '../../lib/session';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/states';

export function SavedRuns({
  revisionId,
  onOpen,
}: {
  revisionId: string;
  onOpen: (r: StrategyAnalysis) => void;
}) {
  const { client, me } = useSession(),
    { t } = useTranslation(),
    requestId = useRef(''),
    L = (k: string) => t('strategy.' + k);
  const runs = useQuery({
    queryKey: ['strategy-runs', me?.position.id, revisionId],
    queryFn: () => client.strategy.runs(revisionId),
    refetchInterval: (q) =>
      q.state.data?.some((x) => x.state === 'running' || x.state === 'queued') ? 1500 : false,
  });
  const queue = useMutation({
    mutationFn: () => {
      requestId.current ||= uuidv7();
      return client.strategy.queue(revisionId, requestId.current);
    },
    onSuccess: () => {
      requestId.current = '';
      void runs.refetch();
    },
  });
  const open = useMutation({ mutationFn: (id: string) => client.strategy.runReport(id), onSuccess: onOpen });
  return (
    <section>
      <h3>{L('refreshes')}</h3>
      <Button
        variant="secondary"
        disabled={queue.isPending || runs.data?.some((r) => r.state === 'queued' || r.state === 'running')}
        onClick={() => queue.mutate()}
      >
        {L('queue')}
      </Button>
      <ul>
        {runs.data?.map((r) => (
          <li key={r.id}>
            {formatDateTimeIST(r.createdAt)} · {L(r.state)}{' '}
            {r.state === 'ready' && (
              <Button variant="ghost" onClick={() => open.mutate(r.id)}>
                {L('openRun')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {(runs.isError || queue.isError || open.isError) && (
        <ErrorState error={runs.error ?? queue.error ?? open.error} />
      )}
    </section>
  );
}
