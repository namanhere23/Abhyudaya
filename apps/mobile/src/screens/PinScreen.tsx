import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../state/AppContext';
import { MAX_PIN_LENGTH, PinEntry, type PinStage } from '../components/PinEntry';
import { PIN_PATTERN } from '../lib/pin';
import { haptic } from '../lib/haptics';

export function CreatePinScreen() {
  return <PinScreen setup />;
}

export function UnlockScreen() {
  return <PinScreen setup={false} />;
}

function PinScreen({ setup }: { setup: boolean }) {
  const { t } = useTranslation();
  const { createPin, unlock, session, prefs, signInAgain } = useApp();
  const [first, setFirst] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const stage: PinStage = !setup ? 'unlock' : first === null ? 'create' : 'confirm';
  const name = (prefs.language === 'hi' && session?.nameHi) || session?.name;

  async function submit() {
    if (submitting.current || !PIN_PATTERN.test(pin)) return;
    if (stage === 'create') {
      setFirst(pin);
      setPin('');
      setError(null);
      return;
    }
    if (stage === 'confirm' && pin !== first) {
      setError(t('mobile.pin.mismatch'));
      haptic.warn();
      setFirst(null);
      setPin('');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      if (setup) {
        await createPin(pin);
      } else {
        const result = await unlock(pin);
        if (!result.ok) {
          setPin('');
          haptic.warn();
          setError(
            result.lockedOut ? t('mobile.pin.locked') : t('mobile.pin.wrong', { count: result.remaining }),
          );
        }
      }
    } catch {
      setError(t('common.somethingWentWrong'));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <PinEntry
      stage={stage}
      name={name}
      length={pin.length}
      busy={busy}
      error={error}
      canSubmit={PIN_PATTERN.test(pin)}
      onKey={(key) => {
        if (submitting.current) return;
        setPin((value) => (key === 'delete' ? value.slice(0, -1) : (value + key).slice(0, MAX_PIN_LENGTH)));
        setError(null);
      }}
      onSubmit={() => void submit()}
      onRecover={() => void signInAgain()}
    />
  );
}
