import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { calibrateCourt, MATCH_MAX_FRAMES, MatchAnalysisError } from '@khel/core';
import type { MatchSetup } from '@khel/api-client';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { Field, Input, Select } from '../../components/ui/fields';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { cn } from '../../lib/cn';
import { fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { useLang } from '../registry/shared';
import { CourtOverlay, MarkingControls, type Marks } from './CourtMarker';
import { detectMatch, type DetectResult, type MatchDetector } from './detector';
import { analysisRate, measureFrameRate } from './frames';
import { PlayersEditor, type PlayerLabel } from './PlayersEditor';
import { courtName, fmtClock, matchError, useMatchSetup } from './shared';

const STEPS = ['video', 'court', 'detect', 'players'] as const;
type Step = (typeof STEPS)[number];

/** Analyse a match from one fixed camera (P25): video → court → detection on this device → players. */
export function NewMatchPage({
  detector = detectMatch,
  measure = measureFrameRate,
}: {
  detector?: MatchDetector;
  measure?: (video: HTMLVideoElement) => Promise<number | null>;
}) {
  const { t } = useTranslation();
  const setup = useMatchSetup();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('match.new.title')} intro={t('match.new.intro')} />
      {setup.isPending ? (
        <Skeleton className="h-96" />
      ) : setup.isError ? (
        <ErrorState error={setup.error} onRetry={() => void setup.refetch()} />
      ) : (
        <Wizard setup={setup.data} detector={detector} measure={measure} />
      )}
    </div>
  );
}

function Wizard({
  setup,
  detector,
  measure,
}: {
  setup: MatchSetup;
  detector: MatchDetector;
  measure: (video: HTMLVideoElement) => Promise<number | null>;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { client } = useSession();
  const courts = Object.entries(setup.courts);
  const [step, setStep] = useState<Step>('video');
  const [courtCode, setCourtCode] = useState(courts.length === 1 ? courts[0]![0] : '');
  const [title, setTitle] = useState('');
  const [recordedOn, setRecordedOn] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ width: number; height: number; durationS: number } | null>(null);
  const [videoFps, setVideoFps] = useState<number | null>(null);
  const [fpsText, setFpsText] = useState('');
  const [measuring, setMeasuring] = useState(false);
  const [time, setTime] = useState(0);
  const [marks, setMarks] = useState<Marks>({ clicks: {}, skipped: [] });
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [result, setResult] = useState<DetectResult | null>(null);
  const [labels, setLabels] = useState<Record<string, PlayerLabel>>({});
  const videoRef = useRef<HTMLVideoElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!file) return;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  useEffect(() => () => abort.current?.abort(), []);

  const court = setup.courts[courtCode] ?? null;
  const fps = videoFps && videoFps > 0 ? analysisRate(videoFps, setup.detection.analysisFps) : 0;
  const frames = meta && fps ? Math.min(MATCH_MAX_FRAMES, Math.floor(meta.durationS * fps)) : 0;
  const tooLong = !!meta && meta.durationS > setup.settings.maxMinutes * 60;
  const lowFps = fps > 0 && fps < setup.settings.minFps;
  const fit = useMemo(() => {
    if (!court || !meta || Object.keys(marks.clicks).length < 4) return null;
    try {
      return { calibration: calibrateCourt(court, marks.clicks, meta, setup.settings), error: null };
    } catch (e) {
      return { calibration: null, error: e instanceof MatchAnalysisError ? e.code : 'calibration_points' };
    }
  }, [court, meta, marks.clicks, setup.settings]);

  const loaded = async () => {
    const v = videoRef.current;
    if (!v) return;
    setMeta({ width: v.videoWidth, height: v.videoHeight, durationS: v.duration });
    setMeasuring(true);
    try {
      const rate = await measure(v);
      if (rate) {
        setVideoFps(rate);
        setFpsText(fmtNumber(rate, 2));
      }
    } finally {
      setMeasuring(false);
    }
  };

  const run = async () => {
    if (!court || !fit?.calibration || !videoRef.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setDetectError(null);
    setProgress({ done: 0, total: frames });
    let shown = 0;
    try {
      const out = await detector({
        video: videoRef.current,
        court,
        calibration: fit.calibration,
        settings: setup.settings,
        detection: setup.detection,
        poseModel: setup.poseModel,
        fps,
        frames,
        signal: controller.signal,
        onProgress: (done, total) => {
          if (done !== total && done - shown < total / 200) return;
          shown = done;
          setProgress({ done, total });
        },
      });
      if (controller.signal.aborted) return;
      if (!out.observations.players.length)
        throw new MatchAnalysisError('no_players', t('match.errors.no_players'));
      setResult(out);
      setLabels(
        Object.fromEntries(out.observations.players.map((p) => [p.key, { athlete: null, hand: p.hand }])),
      );
      setStep('players');
    } catch (e) {
      if (!controller.signal.aborted)
        setDetectError(e instanceof MatchAnalysisError ? t(`match.errors.${e.code}`) : matchError(t, e));
    } finally {
      setProgress(null);
      abort.current = null;
    }
  };

  const save = useMutation({
    mutationFn: () => {
      const obs = result!.observations;
      return client.match.create({
        courtCode,
        title: title.trim(),
        recordedOn: recordedOn || undefined,
        clicks: marks.clicks,
        observations: {
          ...obs,
          players: obs.players.map((p) => ({ ...p, hand: labels[p.key]?.hand ?? p.hand })),
        },
        participants: obs.players.map((p) => ({
          playerKey: p.key,
          athleteId: labels[p.key]?.athlete?.id ?? null,
          handedness: labels[p.key]?.hand ?? p.hand,
        })),
      });
    },
    onSuccess: async (d) => {
      await qc.invalidateQueries({ queryKey: ['match', 'list'] });
      void navigate(`/match-analysis/${d.id}`);
    },
  });

  const videoReady = !!court && !!title.trim() && !!meta && fps > 0 && !tooLong && !lowFps;
  const size = meta ? { width: meta.width, height: meta.height } : null;
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-wrap gap-2 text-sm" aria-label={t('match.new.steps')}>
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={s === step ? 'step' : undefined}
            className={cn(
              'rounded-full border px-3 py-1',
              s === step
                ? 'border-action bg-action-soft font-semibold text-action'
                : 'border-line text-ink-muted',
            )}
          >
            {i + 1}. {t(`match.new.step.${s}`)}
          </li>
        ))}
      </ol>
      <Card>
        <CardBody className="flex flex-col gap-4">
          {step === 'video' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('match.new.court')} required>
                {({ id }) => (
                  <Select id={id} value={courtCode} onChange={(e) => setCourtCode(e.target.value)}>
                    <option value="">{t('match.new.chooseCourt')}</option>
                    {courts.map(([code, c]) => (
                      <option key={code} value={code}>
                        {courtName(lang, c, code)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={t('match.new.name')} required>
                {({ id }) => (
                  <Input id={id} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
                )}
              </Field>
              <Field label={t('match.new.recordedOn')}>
                {({ id }) => (
                  <Input
                    id={id}
                    type="date"
                    value={recordedOn}
                    onChange={(e) => setRecordedOn(e.target.value)}
                  />
                )}
              </Field>
              <Field
                label={t('match.new.file')}
                hint={t('match.new.fileHint', { minutes: setup.settings.maxMinutes })}
                required
              >
                {({ id, describedBy }) => (
                  <input
                    id={id}
                    aria-describedby={describedBy}
                    type="file"
                    accept="video/*"
                    className="text-sm"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setFile(f);
                      setMeta(null);
                      setVideoFps(null);
                      setFpsText('');
                      setMarks({ clicks: {}, skipped: [] });
                      if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, '').slice(0, 120));
                    }}
                  />
                )}
              </Field>
              {meta && (
                <Field
                  label={t('match.new.fps')}
                  hint={
                    measuring ? t('match.new.measuring') : t('match.new.fpsHint', { fps: fmtNumber(fps, 2) })
                  }
                  required
                >
                  {({ id, describedBy }) => (
                    <Input
                      id={id}
                      aria-describedby={describedBy}
                      type="number"
                      min={1}
                      step="any"
                      value={fpsText}
                      onChange={(e) => {
                        setFpsText(e.target.value);
                        setVideoFps(Number(e.target.value) || null);
                      }}
                    />
                  )}
                </Field>
              )}
              {meta && (
                <p className="text-sm text-ink-muted sm:col-span-2">
                  {t('match.new.clip', {
                    length: fmtClock(meta.durationS),
                    width: meta.width,
                    height: meta.height,
                  })}
                </p>
              )}
              {tooLong && (
                <p role="alert" className="text-sm text-danger sm:col-span-2">
                  {t('match.new.tooLong', { minutes: setup.settings.maxMinutes })}
                </p>
              )}
              {lowFps && (
                <p role="alert" className="text-sm text-danger sm:col-span-2">
                  {t('match.new.lowFps', { min: setup.settings.minFps })}
                </p>
              )}
            </div>
          )}
          {step === 'court' && court && (
            <>
              <p className="text-sm text-ink-muted">{t('match.court.intro')}</p>
              <MarkingControls court={court} marks={marks} onChange={setMarks} />
            </>
          )}
          {url && (
            <div
              className="relative w-full overflow-hidden rounded-md bg-black"
              style={{ aspectRatio: size ? `${size.width} / ${size.height}` : '16 / 9' }}
            >
              <video
                ref={videoRef}
                src={url}
                className="size-full"
                muted
                playsInline
                preload="auto"
                controls={step === 'video'}
                onLoadedMetadata={() => void loaded()}
                aria-label={t('match.new.video')}
              />
              {step === 'court' && court && size && (
                <CourtOverlay
                  court={court}
                  size={size}
                  marks={marks}
                  onChange={setMarks}
                  calibration={fit?.calibration ?? null}
                />
              )}
            </div>
          )}
          {step === 'court' && court && meta && (
            <>
              <label className="flex flex-col gap-1 text-sm">
                <span>{t('match.court.frame')}</span>
                <input
                  type="range"
                  min={0}
                  max={meta.durationS}
                  step={0.04}
                  value={time}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setTime(v);
                    if (videoRef.current) videoRef.current.currentTime = v;
                  }}
                />
              </label>
              <p
                className={cn('text-sm', fit?.error ? 'text-danger' : 'text-ink-muted')}
                role={fit?.error ? 'alert' : undefined}
              >
                {fit?.calibration
                  ? t('match.court.fit', {
                      rms: fmtNumber(fit.calibration.rmsPx, 1),
                      points: fit.calibration.points,
                    })
                  : fit?.error
                    ? t(`match.errors.${fit.error}`)
                    : t('match.court.needFour')}
              </p>
              {fit?.calibration?.cameraIssue && (
                <p className="text-sm text-ink-muted">
                  {t(`match.cameraIssue.${fit.calibration.cameraIssue}`)}
                </p>
              )}
            </>
          )}
          {step === 'detect' && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-ink-muted">{t('match.detect.privacy')}</p>
              <p className="text-sm">
                {t('match.detect.plan', { frames: fmtNumber(frames), fps: fmtNumber(fps, 2) })}
              </p>
              {progress && (
                <div className="flex flex-col gap-1">
                  <div
                    role="progressbar"
                    aria-label={t('match.detect.progress')}
                    aria-valuemin={0}
                    aria-valuemax={progress.total}
                    aria-valuenow={progress.done}
                    className="h-2 overflow-hidden rounded-full bg-sunken"
                  >
                    <div
                      className="h-full bg-action"
                      style={{ width: `${(100 * progress.done) / Math.max(1, progress.total)}%` }}
                    />
                  </div>
                  <p className="text-sm tabular text-ink-muted">
                    {t('match.detect.frame', {
                      done: fmtNumber(progress.done),
                      total: fmtNumber(progress.total),
                    })}
                  </p>
                </div>
              )}
              {detectError && (
                <p role="alert" className="text-sm text-danger">
                  {detectError}
                </p>
              )}
            </div>
          )}
          {step === 'players' && result && court && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-ink-muted">{t('match.players.intro')}</p>
              <PlayersEditor
                players={result.observations.players.map((p) => ({
                  key: p.key,
                  team: p.team,
                  thumbnail: result.thumbnails[p.key],
                }))}
                labels={labels}
                sportCode={court.sport}
                onChange={(key, label) => setLabels((l) => ({ ...l, [key]: label }))}
              />
              {save.isError && (
                <p role="alert" className="text-sm text-danger">
                  {matchError(t, save.error)}
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {step === 'video' && (
              <Button
                disabled={!videoReady}
                onClick={() => {
                  videoRef.current?.pause();
                  setTime(videoRef.current?.currentTime ?? 0);
                  setStep('court');
                }}
              >
                {t('match.new.next')}
              </Button>
            )}
            {step === 'court' && (
              <>
                <Button variant="secondary" onClick={() => setStep('video')}>
                  {t('match.new.back')}
                </Button>
                <Button disabled={!fit?.calibration} onClick={() => setStep('detect')}>
                  {t('match.new.next')}
                </Button>
              </>
            )}
            {step === 'detect' &&
              (progress ? (
                <Button variant="secondary" onClick={() => abort.current?.abort()}>
                  {t('match.detect.stop')}
                </Button>
              ) : (
                <>
                  <Button variant="secondary" onClick={() => setStep('court')}>
                    {t('match.new.back')}
                  </Button>
                  <Button onClick={() => void run()}>{t('match.detect.start')}</Button>
                </>
              ))}
            {step === 'players' && (
              <Button loading={save.isPending} onClick={() => save.mutate()}>
                {t('match.players.save')}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
