import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useCameraPermissions } from 'expo-camera';
import {
  frameValue,
  istToday,
  LiveRepSet,
  LIVE_SET_MAX_MS,
  LIVE_SET_MAX_SAMPLES,
  uuidv7,
  type LiveRepInput,
} from '@khel/core';
import { useApp } from '../../state/AppContext';
import { Button, Card, Score, T } from '../../components/ui';
import { radius, space } from '../../theme/tokens';
import { LivePoseCamera, PoseOverlay, landmarksOf, type PoseFrame } from './LivePoseCamera';
import {
  confirmOutlier,
  livePublications,
  queueLiveSet,
  type LivePublication,
} from './live-publication';

interface Props {
  athleteId: string;
  testCode: LiveRepInput['testCode'];
  criteria: LiveRepInput['criteria'];
  minFps: number;
  consent: boolean;
  onBusy: (busy: boolean) => void;
}
interface Capture {
  id: string;
  date: string;
  set: LiveRepSet;
  startMs: number;
}
export function LiveRepCapture({ athleteId, testCode, criteria, minFps, consent, onBusy }: Props) {
  const { t } = useTranslation();
  const { store, session, afterWrite } = useApp();
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === 'active');
  const [permission, requestPermission] = useCameraPermissions();
  const capture = useRef<Capture | null>(null);
  const [id, setId] = useState('');
  const [atLimit, setAtLimit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  const [frame, setFrame] = useState<PoseFrame | null>(null);
  const lastPaint = useRef(0);
  const previewPose = useRef<{ ms: number; received: number; angle: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [cameraFailed, setCameraFailed] = useState(false);
  const [jobs, setJobs] = useState<LivePublication[]>([]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (focused && active) return;
    if (capture.current) setError('interrupted');
    capture.current = null;
    setId('');
    setAtLimit(false);
    setBusy(false);
    onBusy(false);
    setReady(false);
    setVisible(false);
    setFrame(null);
  }, [focused, active, onBusy]);
  useEffect(
    () => () => {
      onBusy(false);
    },
    [onBusy],
  );

  useEffect(() => {
    if (!store || !session) return;
    let mounted = true;
    const refresh = async () => {
      const rows = await livePublications(store, session.userId);
      if (mounted) setJobs(rows.filter((r) => r.athleteId === athleteId && r.testCode === testCode));
    };
    const off = store.subscribe(() => void refresh().catch(() => undefined));
    void refresh().catch(() => undefined);
    return () => {
      mounted = false;
      off();
    };
  }, [store, session, athleteId, testCode]);

  function start() {
    if (!store || !ready || capture.current || busy) return;
    const initial = previewPose.current;
    if (!initial || performance.now() - initial.received > 250) {
      setReady(false);
      return;
    }
    const key = uuidv7();
    const set = new LiveRepSet(criteria);
    set.add(0, initial.angle);
    // Anchor the starting posture at the tap so an immediate descent belongs to the first rep.
    capture.current = {
      id: key,
      date: istToday(),
      set,
      startMs: initial.ms + performance.now() - initial.received,
    };
    setAtLimit(false);
    setCount(0);
    setError('');
    setId(key);
    onBusy(true);
  }

  async function stop() {
    const current = capture.current;
    if (!current || !store || !session) return;
    // Freeze the count the coach sees before the first async operation.
    capture.current = null;
    setId('');
    setBusy(true);
    setError('');
    setAtLimit(false);
    const { set } = current;
    try {
      if (!set.analysis.reps.length) {
        setError('no_rep_cycle');
        return;
      }
      if (set.frameRate < minFps) {
        setError('low_fps');
        return;
      }
      await queueLiveSet(store, session.userId, athleteId, {
        sessionId: current.id,
        testCode,
        criteria,
        measuredOn: current.date,
        count: set.analysis.count,
        modelVersion: Platform.OS === 'ios' ? 'mlkit-pose-ios-8.0.0' : 'mlkit-pose-android-18.0.0-beta5',
        samples: set.samples,
      });
      afterWrite();
    } catch {
      // Keep the finished set in memory so a temporary SQLite failure can be retried.
      capture.current = current;
      setError('saveFailed');
    } finally {
      setBusy(false);
      onBusy(!!capture.current);
    }
  }

  function onFrame({ nativeEvent: f }: { nativeEvent: PoseFrame }) {
    const angle = frameValue({ kind: 'reps', ...criteria }, landmarksOf(f), f.aspect);
    const current = capture.current;
    if (current && current.id === f.sessionId && error !== 'saveFailed') {
      const ms = f.ms - current.startMs;
      if (ms > LIVE_SET_MAX_MS || current.set.samples.length >= LIVE_SET_MAX_SAMPLES) {
        setAtLimit(true);
        setId('');
      } else {
        current.set.add(ms, angle);
        setCount(current.set.analysis.count);
      }
    }
    previewPose.current =
      angle !== null && angle >= criteria.high ? { ms: f.ms, received: performance.now(), angle } : null;
    setReady(previewPose.current !== null);
    setVisible(angle !== null);
    const now = Date.now();
    if (now - lastPaint.current > 80) {
      lastPaint.current = now;
      setFrame(f);
    }
  }

  function failed() {
    capture.current = null;
    setId('');
    setBusy(false);
    onBusy(false);
    setCameraFailed(true);
    setReady(false);
    setFrame(null);
    setAtLimit(false);
    setError('cameraFailed');
  }

  const explain = (code: string) =>
    t('video.errors.' + code, {
      defaultValue: t('liveReps.' + code, { defaultValue: t('liveReps.rejected') }),
    });
  const latest = jobs[0];
  return (
    <View style={{ gap: space.sm }}>
      {!consent ? (
        <T tone="muted">{t('video.errors.consent_required')}</T>
      ) : !LivePoseCamera ? (
        <T>{t('liveReps.nativeBuild')}</T>
      ) : !permission?.granted ? (
        <Button label={t('mobileVideo.allowCamera')} onPress={() => void requestPermission()} />
      ) : cameraFailed ? (
        <Button
          label={t('liveReps.retryCamera')}
          onPress={() => {
            setError('');
            setCameraFailed(false);
          }}
        />
      ) : focused && active ? (
        <>
          <View
            style={{
              aspectRatio: 3 / 4,
              overflow: 'hidden',
              borderRadius: radius.card,
              backgroundColor: '#101724',
            }}
          >
            <LivePoseCamera style={{ flex: 1 }} sessionId={id} onPose={onFrame} onFailure={failed} />
            {frame && <PoseOverlay frame={frame} />}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Score>{count}</Score>
            <T>{t('liveReps.reps')}</T>
            <View style={{ flex: 1 }}>
              <T tone="muted">
                {t(
                  atLimit
                    ? 'liveReps.limit'
                    : id
                      ? visible
                        ? 'liveReps.tracking'
                        : 'liveReps.lost'
                      : ready
                        ? 'liveReps.ready'
                        : 'liveReps.position',
                )}
              </T>
            </View>
          </View>
          <Button
            variant={id || atLimit ? 'danger' : 'primary'}
            loading={busy}
            label={t(
              id || atLimit
                ? 'liveReps.stop'
                : error === 'saveFailed'
                  ? 'liveReps.retrySave'
                  : 'liveReps.start',
            )}
            disabled={!id && !atLimit && error !== 'saveFailed' && (!store || !ready || busy)}
            onPress={id || atLimit || error === 'saveFailed' ? () => void stop() : start}
          />
        </>
      ) : null}
      {!!error && <T tone="danger">{explain(error)}</T>}
      {jobs
        .filter((j) => j === latest || j.state === 'review' || j.state === 'pending')
        .map((j) => (
          <Card key={j.sessionId}>
            <T weight="700">{t('liveReps.' + j.state, { count: j.count })}</T>
            {j.code && <T tone="muted">{explain(j.code)}</T>}
            {j.state === 'review' && (
              <Button
                label={t('liveReps.confirm')}
                onPress={() => {
                  if (store && session)
                    void Promise.resolve(confirmOutlier(store, session.userId, j))
                      .then(afterWrite)
                      .catch(() => setError('reviewFailed'));
                }}
              />
            )}
          </Card>
        ))}
    </View>
  );
}
