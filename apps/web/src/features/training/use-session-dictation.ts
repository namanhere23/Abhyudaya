import { useEffect, useRef, useState } from 'react';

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
type Phase = 'idle' | 'starting' | 'listening' | 'stopping';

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

export function useSessionDictation() {
  const browser = window as Window & {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  const Ctor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const current = useRef<Recognition | null>(null);

  useEffect(
    () => () => {
      const engine = current.current;
      current.current = null;
      engine?.abort();
    },
    [],
  );

  function start(locale: string) {
    if (!Ctor || current.current) return;
    const prefix = text.trim();
    setError('');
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
      engine.onerror = ({ error: code }) => finish(code === 'aborted' ? '' : errorKey(code));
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
    if (!current.current) return;
    setPhase('stopping');
    current.current.stop(); // The engine can still deliver a final result before onend.
  }

  function edit(value: string) {
    setError('');
    setText(value);
  }

  return {
    available: Boolean(Ctor) && window.isSecureContext !== false,
    text,
    edit,
    phase,
    error,
    start,
    stop,
  };
}
