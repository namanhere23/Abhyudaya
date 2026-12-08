import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Crosshair, ScanLine } from 'lucide-react';
import type { Landmark } from '@khel/core';
import type { VideoSetup } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Switch } from '../../components/ui/fields';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader } from '../registry/shared';
import { FrameScrubber } from './FrameScrubber';
import { createPoseRunner, seek, type PoseRunner } from './pose-runner';
import { SkeletonOverlay } from './SkeletonOverlay';
import { testLabel } from './shared';

type Side = 'a' | 'b';
const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');
/** Frames in a video from a length in seconds (the server's, or the file's once it loads). */
const frameCount = (seconds: number, fps: number) => Math.max(1, Math.floor(seconds * fps));
const clamp = (f: number, total: number) => Math.min(Math.max(0, total - 1), Math.max(0, f));

/**
 * Two attempts side by side (FR-VID-06): each pane steps on its own, or, with linked stepping, both move by
 * the same number of frames from their own sync point (e.g. the take-off frame of each jump), so the same
 * moment of the movement stays lined up. Each video is loaded with the user's own permissions.
 */
export function VideoCompare({ a, b, runner }: { a: string; b: string; runner?: PoseRunner }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const setup = useQuery({ queryKey: ['video', 'setup'], queryFn: () => client.video.setup() });
  const ids = { a, b };
  const [frames, setFrames] = useState<Record<Side, number>>({ a: 0, b: 0 });
  const [sync, setSync] = useState<Record<Side, number>>({ a: 0, b: 0 });
  const [totals, setTotals] = useState<Record<Side, number>>({ a: 1, b: 1 });
  const [linked, setLinked] = useState(false);

  const move = (side: Side, f: number) => {
    setFrames((cur) => {
      const next = { ...cur, [side]: clamp(f, totals[side]) };
      if (linked) {
        const o = other(side);
        next[o] = clamp(sync[o] + (next[side] - sync[side]), totals[o]);
      }
      return next;
    });
  };
  const link = (on: boolean) => {
    setLinked(on);
    // Line pane B up with pane A at once, so the first step already compares the same moment.
    if (on) setFrames((cur) => ({ ...cur, b: clamp(sync.b + (cur.a - sync.a), totals.b) }));
  };

  if (setup.isPending) return <Skeleton className="h-96" />;
  if (setup.isError) return <ErrorState error={setup.error} onRetry={() => setup.refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('video.compare.title')} intro={t('video.compare.intro')} />
      <Card>
        <CardBody className="flex flex-col gap-1">
          <Switch checked={linked} onCheckedChange={link} label={t('video.compare.link')} />
          <p className="text-sm text-ink-muted">{t('video.compare.linkHint')}</p>
        </CardBody>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {(['a', 'b'] as const).map((side) => (
          <ComparePane
            key={side}
            side={side}
            videoId={ids[side]}
            setup={setup.data}
            runner={runner}
            frame={frames[side]}
            syncFrame={sync[side]}
            onTotal={(n) => setTotals((cur) => (cur[side] === n ? cur : { ...cur, [side]: n }))}
            onFrame={(f) => move(side, f)}
            onSync={() => setSync((cur) => ({ ...cur, [side]: frames[side] }))}
          />
        ))}
      </div>
    </div>
  );
}

function ComparePane({
  side,
  videoId,
  setup,
  runner,
  frame,
  syncFrame,
  onTotal,
  onFrame,
  onSync,
}: {
  side: Side;
  videoId: string;
  setup: VideoSetup;
  runner?: PoseRunner;
  frame: number;
  syncFrame: number;
  onTotal: (n: number) => void;
  onFrame: (f: number) => void;
  onSync: () => void;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['video', videoId],
    queryFn: () => client.video.get(videoId),
    retry: false,
  });
  const file = useQuery({
    queryKey: ['video', videoId, 'file'],
    enabled: !!q.data?.hasFile,
    queryFn: async () => URL.createObjectURL(new Blob([await client.video.file(videoId)])),
  });
  const ref = useRef<HTMLVideoElement>(null);
  const [poses, setPoses] = useState<(Landmark[] | null)[] | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [fileSeconds, setFileSeconds] = useState<number | null>(null);
  const seconds = q.data?.durationMs ? q.data.durationMs / 1000 : fileSeconds;
  const total = q.data && seconds ? frameCount(seconds, q.data.frameRate) : 1;

  useEffect(() => void (q.data && onTotal(total)), [q.data, total, onTotal]);
  useEffect(() => () => void (file.data && URL.revokeObjectURL(file.data)), [file.data]);
  useEffect(() => {
    if (ref.current && q.data && file.data) void seek(ref.current, (frame + 0.5) / q.data.frameRate);
  }, [frame, q.data, file.data]);
  const runPose = useMutation({
    mutationFn: async () => {
      const run = runner ?? (await createPoseRunner(setup.poseModel));
      const out = await run(ref.current!, { fps: q.data!.frameRate, frames: total, onProgress: () => {} });
      setPoses(out);
      return out;
    },
  });

  const title = t(side === 'a' ? 'video.compare.paneA' : 'video.compare.paneB');
  return (
    <Card aria-label={title}>
      {q.isPending ? (
        <CardBody>
          <Skeleton className="h-64" />
        </CardBody>
      ) : q.isError ? (
        <CardBody>
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        </CardBody>
      ) : (
        <>
          <CardHeader
            title={`${title} · ${testLabel(t, q.data.testCode, setup)}`}
            description={`${fmtDate(q.data.createdAt)} · ${q.data.frameRate} fps`}
          />
          <CardBody className="flex flex-col gap-3">
            {file.data ? (
              <div className="relative overflow-hidden rounded-md bg-black">
                <video
                  ref={ref}
                  src={file.data}
                  className="block w-full"
                  muted
                  playsInline
                  preload="auto"
                  onLoadedMetadata={(e) => setFileSeconds(e.currentTarget.duration)}
                />
                <SkeletonOverlay
                  pose={poses?.[frame] ?? null}
                  showSkeleton={showSkeleton}
                  lines={[]}
                  pending={null}
                  marking={false}
                  onPoint={() => {}}
                />
              </div>
            ) : (
              <EmptyState>{t('video.noFile')}</EmptyState>
            )}
            <FrameScrubber frame={frame} total={total} fps={q.data.frameRate} onChange={onFrame} />
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" icon={<Crosshair size={16} />} onClick={onSync}>
                {t('video.compare.syncHere')}
              </Button>
              <span className="text-sm text-ink-muted tabular-nums">
                {t('video.compare.syncAt', { frame: syncFrame + 1 })}
              </span>
              {file.data && (
                <>
                  <Button
                    variant="secondary"
                    icon={<ScanLine size={16} />}
                    onClick={() => runPose.mutate()}
                    loading={runPose.isPending}
                  >
                    {t('video.runPose')}
                  </Button>
                  <Switch
                    checked={showSkeleton}
                    onCheckedChange={setShowSkeleton}
                    label={t('video.skeleton')}
                  />
                </>
              )}
            </div>
            {runPose.isError && <ErrorState error={runPose.error} />}
          </CardBody>
        </>
      )}
    </Card>
  );
}

/** The route: /videos/compare?a=<video id>&b=<video id>. */
export function VideoComparePage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const a = params.get('a');
  const b = params.get('b');
  if (!a || !b) return <EmptyState>{t('video.compare.pickTwo')}</EmptyState>;
  return <VideoCompare a={a} b={b} />;
}
