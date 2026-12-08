import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import * as Speech from 'expo-speech';
import { challengeCaption, type PushUpChallenge } from '@khel/core';
import { ApiError } from '@khel/api-client';
import { useApp } from '../../state/AppContext';
import { Button, Card, T } from '../../components/ui';

export function MobileChallenge({ athleteId, portal = false }: { athleteId: string; portal?: boolean }) {
  const { client } = useApp();
  const { t, i18n } = useTranslation();
  const [challenge, setChallenge] = useState<PushUpChallenge>();
  const [failed, setFailed] = useState(false);
  const [voiceError, setVoiceError] = useState(false);
  const generation = useRef(0);
  const speaking = useRef(false);
  const lang = i18n.language.startsWith('hi') ? 'hi' : 'en';
  const request = useRef(0);
  const load = useCallback(() => {
    const token = ++request.current;
    setChallenge(undefined);
    setFailed(false);
    setVoiceError(false);
    void client.video.challenges(athleteId, portal).then(
      (board) => {
        if (request.current === token)
          setChallenge(board.challenges.find((e) => e.state === 'approved' || e.state === 'evaluated'));
      },
      (e: unknown) => {
        if (request.current === token && !(e instanceof ApiError && e.problem?.code === 'consent_required'))
          setFailed(true);
      },
    );
  }, [client, athleteId, portal]);
  useFocusEffect(
    useCallback(() => {
      load();
      return () => {
        request.current++;
        generation.current++;
        if (speaking.current) {
          speaking.current = false;
          void Speech.stop().catch(() => {});
        }
      };
    }, [load]),
  );
  async function speak(text: string) {
    const at = ++generation.current;
    setVoiceError(false);
    try {
      await Speech.stop();
      const voices = await Speech.getAvailableVoicesAsync();
      if (at !== generation.current) return;
      const voice = voices.find((v) => v.language.toLowerCase().split(/[-_]/)[0] === lang);
      if (!voice) {
        setVoiceError(true);
        return;
      }
      speaking.current = true;
      Speech.speak(text, {
        language: voice.language,
        voice: voice.identifier,
        onDone: () => {
          if (at === generation.current) speaking.current = false;
        },
        onError: () => {
          if (at === generation.current) setVoiceError(true);
        },
      });
    } catch {
      if (at === generation.current) setVoiceError(true);
    }
  }
  if (failed)
    return (
      <Card>
        <T>{t('bt.evidenceFailed')}</T>
        <Button label={t('bt.retry')} onPress={load} />
      </Card>
    );
  if (!challenge?.selected) return null;
  const trial = challenge.trials.at(-1);
  const cue = t('bt.cues.' + challenge.selected);
  const result = trial
    ? [
        t('bt.outcome.' + trial.comparison.outcome),
        t('bt.metric.' + challenge.selected),
        ...challengeCaption(trial).map((s) => t('bt.' + s.key, s.params)),
      ].join(' ')
    : '';
  return (
    <Card>
      <T weight="700">{t('bt.title')}</T>
      <T weight="600">{t('bt.state.' + challenge.state)}</T>
      <T>{cue}</T>
      {!!result && <T>{result}</T>}
      <Button label={t('bt.listen')} onPress={() => void speak([cue, result].filter(Boolean).join(' '))} />
      {voiceError && <T>{t('bt.noVoice')}</T>}
    </Card>
  );
}
