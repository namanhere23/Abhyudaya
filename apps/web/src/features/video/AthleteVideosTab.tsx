import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Columns2, Video } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { CaptureForm } from './CaptureForm';
import type { PoseRunner } from './pose-runner';
import { testLabel } from './shared';
import { VideoReview } from './VideoReview';
import { BreakthroughCoach } from './BreakthroughCoach';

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
  const [mode, setMode] = useState<'list' | 'new' | 'push-ups'>('list');
  const [open, setOpen] = useState<{ id: string; src: string | null } | null>(null);
  const navigate = useNavigate();
  /** Two videos chosen for side-by-side comparison (FR-VID-06). */
  const [picked, setPicked] = useState<string[]>([]);
  const pick = (id: string, on: boolean) =>
    setPicked((cur) => (on ? [...cur.filter((x) => x !== id), id].slice(-2) : cur.filter((x) => x !== id)));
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
            mode === 'list' ? (
              <div className="flex flex-wrap gap-2">
                {(list.data?.length ?? 0) >= 2 && (
                  <Button
                    variant="secondary"
                    icon={<Columns2 size={16} />}
                    disabled={picked.length !== 2}
                    onClick={() => navigate(`/videos/compare?a=${picked[0]}&b=${picked[1]}`)}
                  >
                    {t('video.compare.action')}
                  </Button>
                )}
                {capture && (
                  <Button variant="secondary" onClick={() => navigate('/drills?athlete=' + encodeURIComponent(athleteId))}>
                    {t('drills.title')}
                  </Button>
                )}
                {capture && (
                  <Button icon={<Video size={16} />} onClick={() => setMode('new')}>
                    {t('video.new')}
                  </Button>
                )}
              </div>
            ) : undefined
          }
        />
        {mode !== 'list' && (
          <CardBody>
            <CaptureForm
              athleteId={athleteId}
              setup={setup.data}
              initialTestCode={mode === 'push-ups' ? 'PUSH_UPS' : undefined}
              onCancel={() => setMode('list')}
              onCreated={(v, file) => {
                void qc.invalidateQueries({ queryKey: ['video', 'athlete', athleteId] });
                setMode('list');
                setOpen({ id: v.id, src: URL.createObjectURL(file) });
              }}
            />
          </CardBody>
        )}
      </Card>
      {mode === 'list' && can('video.view') && (
        <BreakthroughCoach
          key={athleteId}
          athlete={athleteId}
          onRecord={capture ? () => setMode('push-ups') : undefined}
        />
      )}
      {list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : list.data?.length ? (
        <ul className="flex flex-col gap-2">
          {list.data.map((v) => (
            <li key={v.id} className="flex items-center gap-3">
              {list.data.length >= 2 && (
                <Checkbox
                  checked={picked.includes(v.id)}
                  onCheckedChange={(on) => pick(v.id, on)}
                  label={
                    <span className="sr-only">
                      {t('video.compare.select', {
                        video: `${testLabel(t, v.testCode, setup.data)} ${fmtDate(v.createdAt)}`,
                      })}
                    </span>
                  }
                />
              )}
              <button
                type="button"
                className="flex w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-card)] border border-line bg-surface p-3 text-start hover:bg-sunken"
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
