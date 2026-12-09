import { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { liveRepCriteria } from '@khel/core';
import { LiveRepCapture } from './LiveRepCapture';
import { ApiError, type VideoSetup } from '@khel/api-client';
import { useApp } from '../../state/AppContext';
import { Button, Card, Chip, Field, Screen, SectionTitle, T } from '../../components/ui';
import { athletes as listAthletes, type Athlete } from '../../offline/repos';
import { radius, space } from '../../theme/tokens';
import { PushUpReports } from './PushUpReports';
import { MobileChallenge } from './MobileChallenge';
import { checkCapture, flushCaptures, loadVideoSetup, minFpsFor, saveCapture } from './capture';

/** Live rep sets publish from the camera. Other test types keep the clip capture and review flow. */
export function VideoCaptureScreen({ athleteId: initial }: { athleteId?: string }) {
  const { t, i18n } = useTranslation();
  const { client, store, session } = useApp();
  const [camera, requestCamera] = useCameraPermissions();
  const [mic, requestMic] = useMicrophonePermissions();
  const cam = useRef<CameraView>(null);
  const [setup, setSetup] = useState<VideoSetup | null>(null);
  const [all, setAll] = useState<Athlete[]>([]);
  const [filter, setFilter] = useState('');
  const [athleteId, setAthleteId] = useState(initial ?? '');
  const [testCode, setTestCode] = useState('');
  const [fps, setFps] = useState('');
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<{ uri: string; ms: number } | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'action' | 'danger' } | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!store) return;
      void (async () => {
        const send = (id: string, input: Parameters<typeof client.video.capture>[1]) =>
          client.video.capture(id, input);
        await flushCaptures(send, store).catch(() => undefined);
        const s = (await loadVideoSetup(() => client.video.setup(), store)).setup;
        setSetup(s);
        setAll(await listAthletes(store));
      })();
    }, [client, store]),
  );

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return all
      .filter((a) => !q || a.nameEn.toLowerCase().includes(q) || a.humanId.toLowerCase().includes(q))
      .slice(0, 8);
  }, [all, filter]);
  const name = (a: Athlete) => (i18n.language === 'hi' && a.nameHi ? a.nameHi : a.nameEn);
  const problem = setup && testCode ? checkCapture(setup, testCode, Number(fps)) : null;

  async function record() {
    if (!cam.current) return;
    if (recording) return cam.current.stopRecording();
    setClip(null);
    setRecording(true);
    const started = Date.now();
    try {
      const res = await cam.current.recordAsync({ maxDuration: 60 });
      if (res) setClip({ uri: res.uri, ms: Date.now() - started });
    } finally {
      setRecording(false);
    }
  }

  async function save() {
    if (!store || !clip) return;
    setSaving(true);
    setMessage(null);
    try {
      const r = await saveCapture((id, input) => client.video.capture(id, input), store, {
        athleteId,
        input: { testCode, frameRate: Number(fps), durationMs: clip.ms },
        uri: clip.uri,
        recordedAt: new Date().toISOString(),
      });
      setMessage({
        text: t(r.status === 'sent' ? 'mobileVideo.saved' : 'mobileVideo.queued'),
        tone: 'action',
      });
      setClip(null);
    } catch (e) {
      const code = e instanceof ApiError ? e.problem?.code : undefined;
      const key = `video.errors.${code}`;
      setMessage({
        text: code && t(key) !== key ? t(key) : e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    } finally {
      setSaving(false);
    }
  }

  const exercise = setup?.analysis[testCode];
  const criteria = exercise && liveRepCriteria(exercise);
  const selected = all.find((a) => a.id === athleteId);
  const liveTest = testCode === 'PUSH_UPS' || testCode === 'CURL_UPS' ? testCode : null;
  const granted = camera?.granted && mic?.granted;
  return (
    <Screen>
      <T tone="muted">{t('mobileVideo.intro')}</T>
      <View pointerEvents={liveBusy || recording ? 'none' : 'auto'} style={{ gap: space.xs }}>
        <SectionTitle>{t('mobileVideo.pickAthlete')}</SectionTitle>
        <Field label={t('common.search')} value={filter} onChangeText={setFilter} autoCorrect={false} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {shown.map((a) => (
            <Chip
              key={a.id}
              label={`${name(a)} · ${a.humanId}`}
              selected={athleteId === a.id}
              onPress={() => setAthleteId(a.id)}
            />
          ))}
        </View>
        <SectionTitle>{t('video.test')}</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {Object.entries(setup?.analysis ?? {}).map(([code, a]) => (
            <Chip
              key={code}
              label={t(`video.exercise.${code}`, { defaultValue: `${code} · ${t(`video.kind.${a.kind}`)}` })}
              selected={testCode === code}
              onPress={() => {
                setTestCode(code);
                setMessage(null);
                setClip(null);
                if (setup) setFps(String(minFpsFor(setup, code)));
              }}
            />
          ))}
        </View>
      </View>
      {liveTest
        ? selected &&
          criteria &&
          setup && (
            <LiveRepCapture
              key={athleteId + testCode}
              athleteId={athleteId}
              testCode={liveTest}
              criteria={criteria}
              minFps={minFpsFor(setup, testCode)}
              consent={
                setup.consentPurpose === null ||
                selected.consentPurposes?.includes(setup.consentPurpose ?? 'video') === true
              }
              onBusy={setLiveBusy}
            />
          )
        : !!testCode && (
            <>
              <Field
                label={t('video.fps')}
                hint={setup && testCode ? t('video.fpsHint', { min: minFpsFor(setup, testCode) }) : undefined}
                error={problem === 'low_fps' ? t('video.errors.low_fps') : null}
                keyboardType="numeric"
                value={fps}
                onChangeText={setFps}
              />
              {granted ? (
                <View style={{ aspectRatio: 3 / 4, borderRadius: radius.card, overflow: 'hidden' }}>
                  <CameraView
                    ref={cam}
                    style={{ flex: 1 }}
                    facing="back"
                    mode="video"
                    accessibilityLabel={t('mobileVideo.title')}
                  />
                </View>
              ) : (
                <Card>
                  <T>{t('mobileVideo.noCamera')}</T>
                  <Button
                    label={t('mobileVideo.allowCamera')}
                    onPress={() => void requestCamera().then(() => requestMic())}
                  />
                </Card>
              )}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <Button
                  label={recording ? t('mobileVideo.stop') : t('mobileVideo.record')}
                  variant={recording ? 'danger' : 'primary'}
                  onPress={() => void record()}
                  disabled={!recording && (!granted || !athleteId || !setup || !testCode || !!problem)}
                />
                <Button
                  label={t('mobileVideo.save')}
                  variant="secondary"
                  onPress={() => void save()}
                  loading={saving}
                  disabled={!clip || recording}
                />
              </View>
              {message ? (
                <View accessibilityLiveRegion="polite">
                  <T tone={message.tone}>{message.text}</T>
                </View>
              ) : null}
            </>
          )}
      {!!athleteId && session?.capabilities['video.view'] && (
        <>
          <MobileChallenge key={'challenge-' + athleteId} athleteId={athleteId} />
          <PushUpReports key={athleteId} athleteId={athleteId} />
        </>
      )}
    </Screen>
  );
}
