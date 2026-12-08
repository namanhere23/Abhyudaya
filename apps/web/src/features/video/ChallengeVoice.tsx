import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
export function useChallengeVoice() {
  const { i18n } = useTranslation();
  const lang = i18n.language.startsWith('hi') ? 'hi' : 'en';
  const owned = useRef<SpeechSynthesisUtterance | null>(null);
  const [error, setError] = useState(false);
  const stop = useCallback(() => {
    if (owned.current && 'speechSynthesis' in window) {
      owned.current = null;
      window.speechSynthesis.cancel();
    }
  }, []);
  useEffect(() => stop, [lang, stop]);
  const speak = (text: string) => {
    stop();
    setError(false);
    if (!('speechSynthesis' in window)) {
      setError(true);
      return;
    }
    const synth = window.speechSynthesis;
    const voices = synth.getVoices();
    const voice = voices.find((v) => v.lang.toLowerCase().startsWith(lang));
    if (voices.length && !voice) {
      setError(true);
      return;
    }
    const msg = new SpeechSynthesisUtterance(text);
    owned.current = msg;
    msg.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    msg.voice = voice ?? null;
    msg.onerror = () => {
      if (owned.current === msg) setError(true);
    };
    msg.onend = () => {
      if (owned.current === msg) owned.current = null;
    };
    synth.speak(msg);
  };
  return { speak, stop, error };
}
export function ChallengeVoice({ text }: { text: string }) {
  const { t } = useTranslation();
  const voice = useChallengeVoice();
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => voice.speak(text)}>
        {t('bt.listen')}
      </Button>
      {voice.error && <p role="status">{t('bt.noVoice')}</p>}
    </>
  );
}
