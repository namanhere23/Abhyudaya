import { useEffect, useRef, useState } from 'react';
import {
  canDictateOnDevice,
  canRecordClip,
  SessionRecorder,
  type TranscribeClip,
  type DevicePhase,
} from './device-dictation';

/** Some browsers expose only the prefixed Web Speech API. */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;
type Phase = 'idle' | 'listening' | 'stopping' | DevicePhase;

function errorKey(code: string) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
    case 'NotAllowedError':
    case 'SecurityError':
      return 'training.voice.permission';
    case 'audio-capture':
    case 'NotFoundError':
      return 'training.voice.noMic';
    case 'no-speech':
      return 'training.voice.noSpeech';
    case 'network':
      return 'training.voice.network';
    case 'language-not-supported':
      return 'training.voice.languageUnavailable';
    default:
      return 'training.voice.captureFailed';
  }
}

export function useSessionDictation(metaTranscribe?: TranscribeClip) {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  const Ctor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const current = useRef<Recognition | null>(null);
  const device = useRef<SessionRecorder | null>(null);
  const [preference, setPreference] = useState<'device' | 'browser' | 'meta'>();
  const [deviceReady, setDeviceReady] = useState(false);
  const deviceAvailable = canDictateOnDevice() && window.isSecureContext !== false;
  const metaAvailable = Boolean(metaTranscribe && canRecordClip() && window.isSecureContext !== false);
  const useMeta = metaAvailable && (!preference || preference === 'meta');
  const useDevice =
    !useMeta && deviceAvailable && (preference === 'device' || !Ctor || error === 'training.voice.network');

  useEffect(
    () => () => {
      const engine = current.current;
      current.current = null;
      engine?.abort();
      device.current?.dispose();
      device.current = null;
    },
    [],
  );

  function releaseDevice() {
    device.current?.dispose();
    device.current = null;
    setDeviceReady(false);
    setPhase('idle');
  }

  function prepareRecorder(remote?: TranscribeClip) {
    setPhase(remote ? 'starting' : 'loadingModel');
    try {
      device.current = new SessionRecorder(
        {
          phase: setPhase,
          reply(message) {
            if (remote) releaseDevice();
            if (message.type === 'error') {
              if (message.key === 'training.voice.setupFailed') releaseDevice();
              else setPhase('idle');
              setError(message.key);
              return;
            }
            setPhase('idle');
            if (message.type === 'ready') setDeviceReady(true);
            else if (message.transcript)
              setText((prefix) => [prefix.trim(), message.transcript].filter(Boolean).join(' '));
            else setError('training.voice.noSpeech');
          },
        },
        remote,
      );
    } catch {
      releaseDevice();
      setError('training.voice.setupFailed');
    }
  }

  function start(locale: string) {
    if (phase !== 'idle' || current.current) return;
    setError('');
    if (useMeta && metaTranscribe) {
      setPreference('meta');
      prepareRecorder(metaTranscribe);
      void device.current?.record(locale);
      return;
    }
    if (useDevice) {
      setPreference('device');
      if (!device.current) prepareRecorder();
      else if (deviceReady) {
        setPhase('starting');
        void device.current.record(locale);
      }
      return;
    }
    if (!Ctor) return;
    setPreference('browser');
    const prefix = text.trim();
    try {
      const engine = new Ctor();
      current.current = engine;
      engine.lang = locale;
      engine.continuous = true;
      engine.interimResults = true;
      let heard = '';
      const finish = (message: string) => {
        if (current.current !== engine) return;
        current.current = null;
        setPhase('idle');
        setError(message);
      };
      engine.onstart = () => {
        if (current.current === engine) setPhase((p) => (p === 'starting' ? 'listening' : p));
      };
      engine.onresult = ({ results }) => {
        if (current.current !== engine) return;
        // Results contain the entire recording. Interim words can be revised or withdrawn.
        heard = Array.from(results, (result) => result[0]?.transcript.trim() ?? '')
          .filter(Boolean)
          .join(' ');
        setText([prefix, heard].filter(Boolean).join(' '));
      };
      engine.onend = () => finish(heard ? '' : 'training.voice.noSpeech');
      engine.onerror = ({ error: code }) => {
        if (current.current !== engine) return;
        if (
          canDictateOnDevice() &&
          ['network', 'service-not-allowed', 'language-not-supported'].includes(code)
        ) {
          setPreference('device');
          finish('training.voice.deviceOffered');
        } else finish(code === 'aborted' ? '' : errorKey(code));
      };
      setPhase('starting');
      engine.start();
    } catch (err) {
      current.current = null;
      setPhase('idle');
      const name = err && typeof err === 'object' && 'name' in err ? err.name : '';
      setError(errorKey(typeof name === 'string' ? name : ''));
    }
  }

  function stop() {
    if (device.current) {
      if (phase === 'recording') device.current.stop();
      else releaseDevice();
      return;
    }
    if (!current.current) return;
    setPhase('stopping');
    current.current.stop(); // The engine can still deliver a final result before onend.
  }

  function edit(value: string) {
    setError('');
    setText(value);
  }

  return {
    available: Boolean(Ctor || useDevice || useMeta) && window.isSecureContext !== false,
    useMeta,
    chooseMeta:
      metaAvailable && !useMeta
        ? () => {
            releaseDevice();
            setPreference('meta');
            setError('');
          }
        : undefined,
    useDevice,
    chooseDevice:
      deviceAvailable && !useDevice
        ? () => {
            setPreference('device');
            setError('');
          }
        : undefined,
    deviceReady,
    retryBrowser:
      Ctor && useDevice
        ? () => {
            releaseDevice();
            setPreference('browser');
            setError('');
          }
        : undefined,
    text,
    edit,
    phase,
    error,
    start,
    stop,
  };
}
