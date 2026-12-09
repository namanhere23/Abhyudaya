import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { Camera, Film, Play, Square } from 'lucide-react';
import type { VideoSetup } from '@khel/api-client';
import type { DrillRule } from '@khel/core/video/drill-rule';
import { scoreDrill } from '@khel/core/video/drill-score';
import { missedPosition } from '@khel/core/video/drill-feedback';
import { Button } from '../../components/ui/Button';
import { useSession } from '../../lib/session';
import { SkeletonOverlay } from '../video/SkeletonOverlay';
import { createPoseRunner, FrameReadError, seek } from '../video/pose-runner';
import { FrameScrubber } from '../video/FrameScrubber';
import { sampleClip, type TrackedClip } from './sample';
import { SamplePose } from './SamplePose';
import { describeCheck } from './describe-check';

const SAMPLE_FPS = 20,
  MAX_SECONDS = 120;
export function DrillRecording({
  rule,
  athleteId,
  demo,
  purpose = 'replay',
  renderTracked,
}: {
  rule: DrillRule | null;
  athleteId: string | null;
  demo: boolean;
  purpose?: 'coach' | 'athlete' | 'replay';
  renderTracked?: (clip: TrackedClip, frame: number) => ReactNode;
}) {
  const { t } = useTranslation(),
    { client } = useSession();
  const [clip, setClip] = useState<TrackedClip | null>(null),
    [url, setUrl] = useState(''),
    [frame, setFrame] = useState(0),
    [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0),
    [progress, setProgress] = useState<number | null>(null),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState('');
  const [recording, setRecording] = useState(false);
  const [decoded, setDecoded] = useState(false);
  const capturedSeconds = useRef(0);
  const video = useRef<HTMLVideoElement>(null),
    preview = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null),
    recorder = useRef<MediaRecorder | null>(null),
    cancel = useRef<AbortController | null>(null),
    live = useRef(true);
  const choose = useRef<HTMLInputElement>(null);
  const coachExample = purpose === 'coach';
  const canChoose = coachExample || Boolean(athleteId);
  const heading = t(
    coachExample ? 'teach.coachClip' : purpose === 'athlete' ? 'teach.athleteClip' : 'drills.recording',
  );
  const reset = () => {
    setPlaying(false);
    setFrame(0);
    setClip(null);
    setDuration(0);
    setDecoded(false);
    capturedSeconds.current = 0;
    setErr('');
  };
  const openFile = (file: Blob) => {
    reset();
    setUrl(URL.createObjectURL(file));
  };
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      cancel.current?.abort();
      if (recorder.current?.state === 'recording') recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(() => {
    if (!playing || !clip) return;
    const interval = setInterval(
      () => setFrame((f) => Math.min(f + 1, clip.frames.length - 1)),
      1000 / clip.fps,
    );
    return () => clearInterval(interval);
  }, [clip, playing]);
  useEffect(() => {
    if (clip && frame === clip.frames.length - 1) setPlaying(false);
  }, [clip, frame]);
  useEffect(() => {
    if (video.current && clip) video.current.currentTime = frame / clip.fps;
  }, [frame, clip]);
  const result = useMemo(
    () => (clip && rule ? scoreDrill(rule, clip.frames, clip.fps, clip.aspect) : null),
    [clip, rule],
  );
  const evidence = useMemo(
    () =>
      purpose === 'athlete' && result && rule && clip
        ? result.attempts.map((a) => missedPosition(rule, a, clip.frames, clip.aspect))
        : [],
    [purpose, result, rule, clip],
  );
  const sample = useMutation({
    mutationFn: () => client.drills.sample(),
    onSuccess: (data) => {
      reset();
      setUrl('');
      setClip(sampleClip(data));
    },
    onError: () => setErr(t('drills.sampleError')),
  });
  const gated = async (fn: () => Promise<void> | void) => {
    if (!canChoose || busy) return;
    setErr('');
    setBusy(true);
    try {
      if (!coachExample && athleteId) await client.drills.access(athleteId);
      if (live.current) await fn();
    } catch (e) {
      if (live.current)
        setErr(
          e instanceof FrameReadError
            ? t('drills.fileError')
            : e instanceof Error
              ? e.message
              : t('drills.cameraError'),
        );
    } finally {
      if (live.current) setBusy(false);
    }
  };
  async function camera() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
      throw new Error(t('drills.cameraError'));
    const s = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    });
    if (!live.current) {
      s.getTracks().forEach((t) => t.stop());
      return;
    }
    stream.current = s;
    try {
      const el = preview.current;
      if (!el) throw new Error(t('drills.cameraError'));
      setRecording(true);
      el.srcObject = s;
      // Some device encoders emit an empty file if recording starts before the camera
      // delivers its first frame, including with a live MediaStreamTrack.
      let timeout: ReturnType<typeof setTimeout> | undefined;
      let callback: number | undefined;
      try {
        await Promise.race([
          el.play().then(() =>
            typeof el.requestVideoFrameCallback === 'function'
              ? new Promise<void>((resolve) => {
                  callback = el.requestVideoFrameCallback(() => resolve());
                })
              : undefined,
          ),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(new Error(t('drills.cameraError'))), 10000);
          }),
        ]);
      } finally {
        clearTimeout(timeout);
        if (callback !== undefined) el.cancelVideoFrameCallback(callback);
      }
      if (!live.current) {
        s.getTracks().forEach((track) => track.stop());
        return;
      }
      // VP8 is broadly available in Chromium even when a working H.264 encoder is absent.
      const mimeType = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const rec = new MediaRecorder(s, mimeType ? { mimeType } : undefined);
      recorder.current = rec;
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      const start = performance.now();
      const timer = setTimeout(() => {
        if (rec.state === 'recording') rec.stop();
      }, MAX_SECONDS * 1000);
      rec.onstop = () => {
        clearTimeout(timer);
        s.getTracks().forEach((t) => t.stop());
        el.srcObject = null;
        if (!live.current) return;
        setRecording(false);
        if (parts.length) {
          openFile(new Blob(parts, { type: rec.mimeType }));
          capturedSeconds.current = Math.min(MAX_SECONDS, (performance.now() - start) / 1000);
        } else setErr(t('drills.fileError'));
      };
      rec.onerror = () => {
        if (live.current) setErr(t('drills.cameraError'));
        if (rec.state === 'recording') rec.stop();
      };
      rec.start();
    } catch (e) {
      s.getTracks().forEach((t) => t.stop());
      if (preview.current) preview.current.srcObject = null;
      if (live.current) setRecording(false);
      throw e;
    }
  }
  async function track() {
    const v = video.current;
    if (!v || !decoded || !duration || duration > MAX_SECONDS) return;
    v.pause();
    const ac = new AbortController();
    cancel.current = ac;
    setPlaying(false);
    setProgress(0);
    try {
      const setup: VideoSetup = await client.video.setup();
      const run = await createPoseRunner(setup.poseModel);
      const frames = await run(v, {
        fps: SAMPLE_FPS,
        frames: Math.max(1, Math.floor(duration * SAMPLE_FPS)),
        signal: ac.signal,
        onProgress: (n) => {
          if (live.current) setProgress(n);
        },
      });
      if (!ac.signal.aborted && live.current) {
        if (!coachExample && athleteId) await client.drills.access(athleteId);
        if (live.current) {
          setClip({ frames, fps: SAMPLE_FPS, aspect: v.videoWidth / v.videoHeight });
          setFrame(0);
        }
      }
    } finally {
      if (live.current) setProgress(null);
    }
  }
  const disabled = busy || recording || sample.isPending;
  return (
    <section className="grid gap-3" aria-label={heading}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold">{heading}</h2>
        {result && (
          <span
            aria-live="polite"
            className="inline-flex items-baseline gap-1.5 rounded-full bg-action px-3 py-1 text-white"
          >
            <strong className="text-xl leading-none tabular-nums">
              {result.goal ? `${result.goal.count} / ${result.goal.target}` : result.count}
            </strong>
            <span className="text-sm">{t(purpose === 'athlete' ? 'teach.matched' : 'drills.count')}</span>
          </span>
        )}
        {demo && purpose !== 'athlete' && (
          <Button
            size="sm"
            variant="secondary"
            loading={sample.isPending}
            disabled={disabled}
            onClick={() => sample.mutate()}
          >
            {t('drills.sample')}
          </Button>
        )}
      </div>
      <div className="relative overflow-hidden rounded-[var(--radius-card)] bg-[#172623] text-white">
        {url && (
          <div className="relative mx-auto" style={clip ? { maxWidth: clip.aspect * 440 } : undefined}>
            <video
              key={url}
              ref={video}
              src={url}
              preload="auto"
              onError={() => {
                setDecoded(false);
                setErr(t('drills.fileError'));
              }}
              onLoadedData={async (e) => {
                const el = e.currentTarget;
                // MediaRecorder WebM often omits the duration field. A seek to the end
                // lets the browser scan this local blob and discover the last timestamp.
                if (!Number.isFinite(el.duration)) {
                  await seek(el, Number.MAX_SAFE_INTEGER / 1000);
                  if (video.current !== el) return;
                  await seek(el, 0);
                }
                if (video.current !== el || el.error) return;
                const seconds = Number.isFinite(el.duration) ? el.duration : capturedSeconds.current;
                setDuration(seconds);
                setDecoded(seconds > 0 && el.videoWidth > 0);
              }}
              className={recording ? 'hidden' : 'block max-h-[440px] w-full'}
              playsInline
              muted
              controls={!clip && !busy}
            />
            {clip && !recording && (
              <SkeletonOverlay
                pose={clip.frames[frame] ?? null}
                showSkeleton
                lines={[]}
                pending={null}
                marking={false}
                onPoint={() => {}}
              />
            )}
          </div>
        )}
        {canChoose && (
          <video
            ref={preview}
            autoPlay
            muted
            playsInline
            className={recording ? 'block max-h-[440px] w-full' : 'hidden'}
          />
        )}
        {!url &&
          !recording &&
          (clip ? (
            <div className="relative mx-auto aspect-[1.6] max-h-[360px]">
              {clip.frames[frame] && <SamplePose pose={clip.frames[frame]} />}
              <span className="absolute left-3 top-3 text-xs">{t('drills.illustration')}</span>
            </div>
          ) : (
            <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-5 text-center">
              <Film aria-hidden size={32} />
              <p>
                {t(
                  coachExample
                    ? 'teach.coachHint'
                    : purpose === 'athlete'
                      ? 'teach.athleteHint'
                      : 'drills.pickClip',
                )}
              </p>
            </div>
          ))}
      </div>
      {clip && (
        <>
          <FrameScrubber
            frame={frame}
            total={clip.frames.length}
            fps={clip.fps}
            onChange={(f) => {
              setPlaying(false);
              setFrame(f);
            }}
          />
          <Button
            variant="secondary"
            size="sm"
            icon={playing ? <Square size={14} /> : <Play size={14} />}
            onClick={() => {
              if (frame === clip.frames.length - 1) setFrame(0);
              setPlaying(!playing);
            }}
          >
            {t(playing ? 'drills.pause' : 'drills.play')}
          </Button>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {canChoose && (
          <>
            <input
              type="file"
              accept="video/*"
              hidden
              ref={choose}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void gated(() => openFile(f));
                e.target.value = '';
              }}
            />
            <Button variant="secondary" disabled={disabled} onClick={() => choose.current?.click()}>
              {t(
                coachExample
                  ? 'teach.uploadCoach'
                  : purpose === 'athlete'
                    ? 'teach.uploadAthlete'
                    : 'drills.upload',
              )}
            </Button>
            <Button
              variant="secondary"
              icon={recording ? <Square size={15} /> : <Camera size={15} />}
              disabled={busy || sample.isPending}
              onClick={() => (recording ? recorder.current?.stop() : void gated(camera))}
            >
              {t(recording ? 'drills.stop' : 'drills.camera')}
            </Button>
          </>
        )}
        {canChoose && url && !clip && (
          <Button
            disabled={disabled || !decoded || !duration || duration > MAX_SECONDS}
            onClick={() => void gated(track)}
          >
            {t(coachExample ? 'teach.learn' : purpose === 'athlete' ? 'teach.check' : 'drills.track')}
          </Button>
        )}
        {progress !== null && (
          <Button variant="ghost" onClick={() => cancel.current?.abort()}>
            {t('common.cancel')}
          </Button>
        )}
      </div>
      {!canChoose && <p className="text-sm text-ink-muted">{t('drills.athleteHint')}</p>}
      {url && (!duration || duration > MAX_SECONDS) && <p className="text-sm">{t('drills.clipLimit')}</p>}
      {progress !== null && (
        <p role="status">
          {t('drills.tracking', {
            n: Math.round((100 * progress) / Math.max(1, Math.floor(duration * SAMPLE_FPS))),
          })}
        </p>
      )}
      {err && (
        <p role="alert" className="text-danger">
          {err}
        </p>
      )}
      {clip && renderTracked?.(clip, frame)}
      {result && (
        <div aria-live="polite" className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
          {purpose === 'athlete' && (
            <p className="font-semibold">
              {t('teach.summary', {
                attempts: result.attempts.length,
                matched: result.count,
                review: result.attempts.filter((a) => a.status === 'missed').length,
              })}
            </p>
          )}
          <p className="my-2 text-sm text-ink-muted">
            {result.goal && (
              <strong className="mb-2 block text-ink">
                {t('drills.goalStatus.' + result.goal.status)} ·{' '}
                {t('drills.goalProgress', { count: result.goal.count, target: result.goal.target })}{' '}
                {result.goal.elapsedMs !== null &&
                  t('drills.goalElapsed', { seconds: result.goal.elapsedMs / 1000 })}
              </strong>
            )}
            {t('drills.tracked', { n: result.totalFrames - result.unseenFrames, total: result.totalFrames })}
          </p>
          {result.attempts.length === 0 && (
            <p>{t(result.unseenFrames === result.totalFrames ? 'teach.noTracking' : 'drills.noAttempts')}</p>
          )}
          <ol className="divide-y divide-line">
            {result.attempts.map((a, i) => (
              <li key={a.first}>
                <button
                  className="flex w-full flex-wrap items-baseline justify-between gap-2 py-2 text-start hover:text-action"
                  onClick={() => {
                    setPlaying(false);
                    setFrame(evidence[i]?.frame ?? a.keyFrame);
                  }}
                >
                  <strong>
                    {t('drills.attempt', { n: i + 1 })} ·{' '}
                    {t((purpose === 'athlete' ? 'teach.outcome.' : 'drills.status.') + a.status)}
                  </strong>
                  <span className="text-sm tabular-nums">
                    {t('drills.holdEvidence', {
                      time: ((evidence[i]?.frame ?? a.keyFrame) / clip!.fps).toFixed(2),
                      holds: a.holdsMs.map((ms) => (ms / 1000).toFixed(2)).join(' / '),
                    })}
                  </span>
                </button>
                {evidence[i] && (
                  <p className="pb-2 text-sm text-ink-muted">
                    {describeCheck(t, evidence[i]!.condition, evidence[i]!.actual)}
                    {evidence[i]!.difference === 0 &&
                      rule &&
                      rule.steps[a.stepsMet]!.holdMs > 0 &&
                      ' ' + t('teach.holdMiss')}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
