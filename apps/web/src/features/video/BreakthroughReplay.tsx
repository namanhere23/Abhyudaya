import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  phaseFrame,
  pushUpBodyLine,
  type PushUpChallenge,
  type RepAnchors,
  type Landmark,
  type ChallengeBoard,
} from '@khel/core';
import { Button } from '../../components/ui/Button';
import { useSession } from '../../lib/session';
import { createPoseRunner } from './pose-runner';
import { SkeletonOverlay } from './SkeletonOverlay';
import { useChallengeVoice } from './ChallengeVoice';

type PaneProps = {
  athlete: string;
  experiment: string;
  videoId: string;
  portal: boolean;
  fps: number;
  anchors: RepAnchors;
  phase: number;
  focus: number;
  issue: boolean;
  label: string;
  model: ChallengeBoard['poseModel'] | null;
  onReady: (ready: boolean) => void;
};
function Pane({
  athlete,
  experiment,
  videoId,
  portal,
  fps,
  anchors,
  phase,
  focus,
  issue,
  label,
  model,
  onReady,
}: PaneProps) {
  const { client } = useSession();
  const { t } = useTranslation();
  const ref = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState(''),
    [failed, setFailed] = useState(false),
    [poses, setPoses] = useState<(Landmark[] | null)[]>([]);
  const target = phaseFrame(anchors, phase);
  const seconds = (target + 0.5) / fps;
  useEffect(() => {
    let active = true,
      blobUrl = '';
    setUrl('');
    setFailed(false);
    onReady(false);
    client.video
      .replayFile(athlete, experiment, videoId, portal)
      .then((bytes) => {
        if (active) {
          blobUrl = URL.createObjectURL(new Blob([bytes]));
          setUrl(blobUrl);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [client, athlete, experiment, videoId, portal, onReady]);
  // Highlight the measured evidence frame. Running pose inference through two whole
  // clips during playback would compete with the visible decoders on phones.
  const evidenceFrame = phaseFrame(anchors, focus);
  useEffect(() => {
    if (!url || !model) return;
    const controller = new AbortController();
    const decoder = document.createElement('video');
    decoder.muted = true;
    decoder.preload = 'auto';
    setPoses([]);
    decoder.onloadeddata = async () => {
      decoder.onloadeddata = null;
      try {
        const run = await createPoseRunner(model);
        const data = await run(decoder, {
          fps,
          startFrame: evidenceFrame,
          frames: 1,
          onProgress: () => {},
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setPoses(data);
      } catch {
        /* The original footage and measured timestamps remain available. */
      }
    };
    decoder.src = url;
    return () => {
      controller.abort();
      decoder.onloadeddata = null;
      decoder.removeAttribute('src');
      decoder.load();
    };
  }, [url, model, fps, evidenceFrame]);
  const sync = () => {
    const el = ref.current;
    if (el && el.readyState >= 1 && !el.seeking && Math.abs(el.currentTime - seconds) > 0.001)
      el.currentTime = seconds;
  };
  useEffect(() => {
    const el = ref.current;
    if (el && el.readyState >= 1 && !el.seeking && Math.abs(el.currentTime - seconds) > 0.001)
      el.currentTime = seconds;
  }, [seconds]);
  const pose = target === evidenceFrame ? (poses[0] ?? null) : null;
  return (
    <section className="grid gap-1">
      <h5 className="font-semibold">{label}</h5>
      {failed ? (
        <p>{t('bt.fileMissing')}</p>
      ) : url ? (
        <div className="relative overflow-hidden rounded-md bg-black">
          <video
            ref={ref}
            src={url}
            muted
            playsInline
            preload="auto"
            className="block w-full"
            onLoadedData={() => {
              sync();
              onReady(true);
            }}
            onSeeked={sync}
            onError={() => {
              setFailed(true);
              onReady(false);
            }}
          />
          <SkeletonOverlay
            pose={pose}
            bodyLine={
              ref.current?.videoHeight
                ? pushUpBodyLine(pose, ref.current.videoWidth / ref.current.videoHeight)
                : null
            }
            showSkeleton
            lines={[]}
            pending={null}
            marking={false}
            onPoint={() => {}}
          />
        </div>
      ) : (
        <p>{t('bt.loadingClip')}</p>
      )}
      <p className="text-sm tabular-nums">
        {t('bt.timestamp', { seconds: (target / fps).toFixed(2) })}
        {Math.abs(phase - focus) < 0.005 && ' · ' + t(issue ? 'bt.flagged' : 'bt.clear')}
      </p>
    </section>
  );
}

export function BreakthroughReplay({
  athlete,
  challenge,
  portal,
  caption,
  model,
}: {
  athlete: string;
  challenge: PushUpChallenge;
  portal: boolean;
  caption: string;
  model: ChallengeBoard['poseModel'];
}) {
  const trial = challenge.trials.at(-1)!;
  const example = trial.comparison.example!;
  const { t } = useTranslation();
  const voice = useChallengeVoice();
  const [phase, setPhase] = useState(example.focus),
    [before, setBefore] = useState(false),
    [after, setAfter] = useState(false);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number>(0);
  const [atEvidence, setAtEvidence] = useState(false);
  useEffect(() => () => cancelAnimationFrame(timer.current), []);
  const stop = () => {
    cancelAnimationFrame(timer.current);
    setPlaying(false);
    voice.stop();
  };
  const timestamp = (rep: RepAnchors, fps: number) => (phaseFrame(rep, example.focus) / fps).toFixed(2);
  const detail = t('bt.replayCaption', {
    rep: example.rep,
    before: timestamp(example.before, challenge.fps),
    after: timestamp(example.after, trial.fps),
  });
  const play = () => {
    if (playing) {
      stop();
      return;
    }
    const start = atEvidence ? example.focus : 0,
      end = atEvidence ? 2 : example.focus;
    const started = performance.now();
    setPhase(start);
    setPlaying(true);
    if (!atEvidence) voice.speak(caption + ' ' + detail);
    const duration = Math.max(
      500,
      1000 *
        Math.max(
          (phaseFrame(example.before, end) - phaseFrame(example.before, start)) / challenge.fps,
          (phaseFrame(example.after, end) - phaseFrame(example.after, start)) / trial.fps,
        ),
    );
    const tick = (now: number) => {
      const part = Math.min(1, (now - started) / duration);
      setPhase(start + (end - start) * part);
      if (part < 1) timer.current = requestAnimationFrame(tick);
      else {
        setPlaying(false);
        setAtEvidence(!atEvidence);
      }
    };
    timer.current = requestAnimationFrame(tick);
  };
  const common = {
    athlete,
    portal,
    experiment: challenge.id,
    phase,
    focus: example.focus,
    model: model.version === challenge.modelVersion ? model : null,
  };
  return (
    <section className="grid gap-3" aria-label={t('bt.replay')}>
      <p>{detail}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Pane
          {...common}
          label={t('bt.baseline')}
          videoId={challenge.videoId}
          fps={challenge.fps}
          anchors={example.before}
          issue={example.beforeIssue}
          onReady={setBefore}
        />
        <Pane
          {...common}
          label={t('bt.followup')}
          videoId={trial.videoId}
          fps={trial.fps}
          anchors={example.after}
          issue={example.afterIssue}
          onReady={setAfter}
        />
      </div>
      <input
        type="range"
        min={0}
        max={2}
        step={0.01}
        aria-label={t('bt.phase')}
        value={phase}
        onChange={(e) => {
          stop();
          setAtEvidence(false);
          setPhase(Number(e.target.value));
        }}
      />
      <Button disabled={!before || !after} onClick={play}>
        {t(playing ? 'bt.pause' : atEvidence ? 'bt.finish' : 'bt.play')}
      </Button>
      {(!before || !after) && (
        <Button variant="secondary" onClick={() => voice.speak(caption + ' ' + detail)}>
          {t('bt.listen')}
        </Button>
      )}
      {voice.error && <p>{t('bt.noVoice')}</p>}
    </section>
  );
}
