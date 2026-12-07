import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Video } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { CaptureForm } from './CaptureForm';
import type { PoseRunner } from './pose-runner';
import { testLabel } from './shared';
import { VideoReview } from './VideoReview';

/** An athlete's videos: start a new measurement or review an earlier one (FR-VID-01…05). */
export function AthleteVideosTab({ athleteId, runner }: { athleteId: string; runner?: PoseRunner }) {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const capture = can('video.capture') !== undefined;
  const setup = useQuery({ queryKey: ['video', 'setup'], queryFn: () => client.video.setup() });
  const list = useQuery({
    queryKey: ['video', 'athlete', athleteId],
    enabled: can('video.view') !== undefined,
    queryFn: () => client.video.list(athleteId),
  });
  const [mode, setMode] = useState<'list' | 'new'>('list');
  const [open, setOpen] = useState<{ id: string; src: string | null } | null>(null);
  useEffect(() => () => void (open?.src && URL.revokeObjectURL(open.src)), [open]);

  if (setup.isPending) return <Skeleton className="h-40" />;
  if (setup.isError) return <ErrorState error={setup.error} onRetry={() => setup.refetch()} />;

  if (open)
    return (
      <div className="flex flex-col gap-3">
        <div>
          <Button variant="ghost" onClick={() => setOpen(null)}>
            {t('common.back')}
          </Button>
        </div>
        <VideoReview videoId={open.id} src={open.src} setup={setup.data} runner={runner} />
      </div>
    );

  return (
    <section className="flex flex-col gap-4" aria-label={t('video.title')}>
      <Card>
        <CardHeader
          title={t('video.title')}
          description={t('video.intro')}
          actions={
            capture && mode === 'list' ? (
              <Button icon={<Video size={16} />} onClick={() => setMode('new')}>
                {t('video.new')}
              </Button>
            ) : undefined
          }
        />
        {mode === 'new' && (
          <CardBody>
            <CaptureForm
              athleteId={athleteId}
              setup={setup.data}
              onCreated={(v, file) => {
                void qc.invalidateQueries({ queryKey: ['video', 'athlete', athleteId] });
                setMode('list');
                setOpen({ id: v.id, src: URL.createObjectURL(file) });
              }}
            />
          </CardBody>
        )}
      </Card>
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.data?.length ? (
        <ul className="flex flex-col gap-2">
          {list.data.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                className="flex w-full flex-wrap items-center gap-2 rounded-md border border-line p-3 text-start hover:bg-surface-sunken"
                onClick={() => setOpen({ id: v.id, src: null })}
              >
                <span className="font-medium">{testLabel(t, v.testCode, setup.data)}</span>
                <span className="text-sm text-ink-muted">
                  {fmtDate(v.createdAt)} · {v.frameRate} fps
                </span>
                {v.resultId && <Badge tone="insight">{t('video.confirmed')}</Badge>}
                <span className="ms-auto text-xs text-ink-muted">
                  {t('video.retention', { date: fmtDate(v.retentionUntil) })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        list.isSuccess && <EmptyState>{t('video.none')}</EmptyState>
      )}
    </section>
  );
}
