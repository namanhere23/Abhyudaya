import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PenLine, ScanLine } from 'lucide-react';
import { signalFromPose, pushUpBodyLine, type Landmark } from '@khel/core';
import { ApiError, type VideoSetup } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Input, Switch } from '../../components/ui/fields';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { FrameScrubber } from './FrameScrubber';
import { MeasurementCard } from './MeasurementCard';
import { createPoseRunner, seek, type PoseRunner } from './pose-runner';
import { SkeletonOverlay, type LinePoint } from './SkeletonOverlay';
import { errorMessage, testLabel } from './shared';

/**
 * Review one video (FR-VID-05): step frame by frame, find the pose in every frame (in this browser), see
 * the skeleton, mark lines and notes, measure on the server from the pose signal, and confirm the value.
 */
export function VideoReview({
  videoId,
  src,
  setup,
  runner,
}: {
  videoId: string;
  /** Local object URL of the file just chosen, or null to load the kept file from the server. */
  src: string | null;
  setup: VideoSetup;
  /** Injected in tests; defaults to MediaPipe. */
  runner?: PoseRunner;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const key = ['video', videoId] as const;
  const q = useQuery({ queryKey: key, queryFn: () => client.video.get(videoId) });
  const remote = useQuery({
    queryKey: ['video', videoId, 'file'],
    enabled: !src && !!q.data?.hasFile,
    queryFn: async () => URL.createObjectURL(new Blob([await client.video.file(videoId)])),
  });
  const url = src ?? remote.data ?? null;
  const ref = useRef<HTMLVideoElement>(null);
  const detection = useRef<AbortController | null>(null);
  useEffect(() => () => detection.current?.abort(), []);
  const [frames, setFrames] = useState(0);
  const [frame, setFrame] = useState(0);
  const [poses, setPoses] = useState<(Landmark[] | null)[] | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [marking, setMarking] = useState(false);
  const [pending, setPending] = useState<LinePoint | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => () => void (remote.data && URL.revokeObjectURL(remote.data)), [remote.data]);
  useEffect(() => {
    if (ref.current && q.data) void seek(ref.current, (frame + 0.5) / q.data.frameRate);
  }, [frame, q.data]);

  const done = () => qc.invalidateQueries({ queryKey: key });
  const annotate = useMutation({
    mutationFn: (body: Parameters<typeof client.video.annotate>[1]) => client.video.annotate(videoId, body),
    onSuccess: done,
  });
  const measure = useMutation({
    mutationFn: (detected: (Landmark[] | null)[]) => {
      const v = q.data!;
      const test = setup.analysis[v.testCode]!;
      const lines = v.annotations
        .filter((a) => a.kind === 'line')
        .map((a) => {
          const d = a.data as { x1: number; x2: number };
          return (d.x1 + d.x2) / 2;
        });
      const aspect = ref.current?.videoHeight ? ref.current.videoWidth / ref.current.videoHeight : 1;
      return client.video.analyse(videoId, {
        signal: signalFromPose(test, detected, aspect),
        ...(v.testCode === 'PUSH_UPS' && {
          hipOffsets: detected.map((p) => pushUpBodyLine(p, aspect)?.offset ?? null),
        }),
        modelVersion: setup.poseModel.version,
        ...(test.kind === 'sprint' && lines.length >= 2 ? { lines } : {}),
      });
    },
    onSuccess: async () => {
      await Promise.all([done(), qc.invalidateQueries({ queryKey: ['breakthrough', q.data!.athleteId] })]);
    },
  });
  const runPose = useMutation({
    mutationFn: async () => {
      const video = ref.current!;
      const controller = new AbortController();
      detection.current = controller;
      setPoses(null);
      measure.reset();
      const run = runner ?? (await createPoseRunner(setup.poseModel));
      setProgress(0);
      const out = await run(video, {
        fps: q.data!.frameRate,
        frames,
        onProgress: setProgress,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setPoses(out);
      if (q.data!.testCode === 'PUSH_UPS') measure.mutate(out);
      if (ref.current) void seek(ref.current, (frame + 0.5) / q.data!.frameRate);
      return out;
    },
    onSettled: () => setProgress(null),
  });

  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const v = q.data;
  const kind = setup.analysis[v.testCode]?.kind;
  const lineMarks = v.annotations.filter((a) => a.kind === 'line' && a.frame === frame);
  const notes = v.annotations.filter((a) => a.kind === 'text');
  const measureError = measure.error instanceof ApiError ? errorMessage(t, measure.error) : null;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader
          title={testLabel(t, v.testCode, setup)}
          description={`${v.frameRate} fps · ${t('video.retention', { date: fmtDate(v.retentionUntil) })}`}
        />
        <CardBody className="flex flex-col gap-3">
          {url ? (
            <div className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-md bg-black">
              <video
                ref={ref}
                src={url}
                className="block w-full"
                muted
                playsInline
                preload="auto"
                onLoadedMetadata={(e) =>
                  setFrames(Math.max(1, Math.floor(e.currentTarget.duration * v.frameRate)))
                }
              />
              <SkeletonOverlay
                pose={poses?.[frame] ?? null}
                bodyLine={
                  v.testCode === 'PUSH_UPS' && ref.current?.videoHeight
                    ? pushUpBodyLine(poses?.[frame] ?? null, ref.current.videoWidth / ref.current.videoHeight)
                    : null
                }
                showSkeleton={showSkeleton}
                lines={lineMarks}
                pending={pending}
                marking={marking}
                onPoint={(p) => {
                  if (!pending) return setPending(p);
                  annotate.mutate({
                    frame,
                    kind: 'line',
                    data: { x1: pending.x, y1: pending.y, x2: p.x, y2: p.y },
                  });
                  setPending(null);
                  setMarking(false);
                }}
              />
            </div>
          ) : (
            <p className="text-sm text-ink-muted">{t('video.noFile')}</p>
          )}
          {url && frames > 0 && (
            <FrameScrubber frame={frame} total={frames} fps={v.frameRate} onChange={setFrame} />
          )}
          {url && v.testCode === 'PUSH_UPS' && (
            <p className="text-sm text-ink-muted">{t('video.form.filmSide')}</p>
          )}
          {url && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                icon={<ScanLine size={16} />}
                onClick={() => runPose.mutate()}
                loading={runPose.isPending}
                disabled={!frames || measure.isPending || (v.testCode === 'PUSH_UPS' && measure.isSuccess)}
              >
                {progress !== null
                  ? t('video.running', { done: progress, total: frames })
                  : v.testCode === 'PUSH_UPS'
                    ? t('video.countPushUps')
                    : t('video.runPose')}
              </Button>
              <Switch checked={showSkeleton} onCheckedChange={setShowSkeleton} label={t('video.skeleton')} />
              <Button
                variant="secondary"
                icon={<PenLine size={16} />}
                aria-pressed={marking}
                onClick={() => {
                  setMarking((m) => !m);
                  setPending(null);
                }}
              >
                {t('video.markLine')}
              </Button>
            </div>
          )}
          {marking && <p className="text-sm text-ink-muted">{t('video.markLineHint')}</p>}
          {kind === 'sprint' && <p className="text-sm text-ink-muted">{t('video.sprintLines')}</p>}
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!note.trim()) return;
              annotate.mutate({ frame, kind: 'text', data: { text: note.trim() } });
              setNote('');
            }}
          >
            <Input
              aria-label={t('video.note')}
              placeholder={t('video.note')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="min-w-0 flex-1"
            />
            <Button type="submit" variant="secondary" disabled={!note.trim()}>
              {t('video.addNote')}
            </Button>
          </form>
          {notes.length > 0 && (
            <ul aria-label={t('video.annotations')} className="flex flex-col gap-1 text-sm">
              {notes.map((n) => (
                <li key={n.id}>
                  <button type="button" className="text-action underline" onClick={() => setFrame(n.frame)}>
                    {t('video.frame', { frame: n.frame + 1, total: frames || n.frame + 1 })}
                  </button>{' '}
                  {String((n.data as { text?: string }).text ?? '')}
                </li>
              ))}
            </ul>
          )}
          {runPose.isError && <ErrorState error={runPose.error} />}
          {measure.isError && !measureError && <ErrorState error={measure.error} />}
          {measureError && (
            <p role="alert" className="text-sm text-danger">
              {measureError}
            </p>
          )}
          <div>
            {v.testCode === 'PUSH_UPS' ? (
              measure.isPending && <p role="status">{t('video.measuring')}</p>
            ) : (
              <Button
                onClick={() => poses && measure.mutate(poses)}
                loading={measure.isPending}
                disabled={!poses || runPose.isPending}
              >
                {measure.isPending ? t('video.measuring') : t('video.measure')}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>
      {v.analyses.map((a) => (
        <MeasurementCard
          key={a.id}
          a={a}
          testCode={v.testCode}
          onFrame={
            url && frames
              ? (f) => {
                  setFrame(Math.min(frames - 1, f));
                  ref.current?.scrollIntoView?.({ block: 'center' });
                }
              : undefined
          }
          onConfirmed={done}
        />
      ))}
    </div>
  );
}
