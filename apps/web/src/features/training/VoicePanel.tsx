import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic, Square } from 'lucide-react';
import { NetworkError, type RosterEntry, type VoiceVocabularyDto } from '@khel/api-client';
import {
  applyVoiceDraft,
  parseVoiceLog,
  type AppliedDraft,
  type SessionDraftState,
  type VoiceDraft,
} from '@khel/core';
import { Button } from '../../components/ui/Button';
import { useSession } from '../../lib/session';
import { TextAreaField } from '../registry/form';
import { pick, useLang } from '../registry/shared';
import { useCodeLabel } from './shared';

/* Web Speech API: not in the TypeScript DOM library, and prefixed in Chrome. */
interface RecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

export function speechRecognition(): RecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Voice entry (FR-TRN-08): speak or type the session log, then fill the form from it. The draft only fills
 * the form; the coach checks the roster and saves. Parsed on the server when online (where an AI parser
 * can be configured) and with the same rules on this device when offline.
 */
export function VoicePanel({
  squadId,
  roster,
  state,
  vocabulary,
  onApply,
}: {
  squadId: string;
  roster: RosterEntry[];
  state: SessionDraftState;
  vocabulary: VoiceVocabularyDto | undefined;
  onApply: (applied: AppliedDraft, draft: VoiceDraft) => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ applied: AppliedDraft; draft: VoiceDraft } | null>(null);
  const rec = useRef<Recognition | null>(null);
  const Ctor = speechRecognition();
  const area = useCodeLabel();
  useEffect(() => () => rec.current?.stop(), []);

  const listen = () => {
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    r.continuous = true;
    r.interimResults = false;
    const start = text ? `${text} ` : '';
    r.onresult = (e) => {
      const said = Array.from(e.results)
        .map((x) => x[0]?.transcript ?? '')
        .join(' ');
      setText(`${start}${said}`.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    r.start();
    setListening(true);
  };

  const parse = async () => {
    setBusy(true);
    try {
      let draft: VoiceDraft;
      try {
        draft = await client.training.voice.parse(squadId, text);
      } catch (err) {
        if (!(err instanceof NetworkError) || !vocabulary) throw err;
        draft = parseVoiceLog(text, roster, vocabulary); // offline: same rules on the device
      }
      const applied = applyVoiceDraft(state, draft, roster);
      setResult({ applied, draft });
      onApply(applied, draft);
    } finally {
      setBusy(false);
    }
  };

  const name = (id: string) => {
    const r = roster.find((x) => x.id === id);
    return r ? pick(lang, r.nameEn, r.nameHi) : id;
  };
  const filled = result?.applied.filled ?? [];
  const nothing = result && !filled.length && !result.draft.ambiguous.length;
  const presentNow = Object.values(result?.applied.state.marks ?? {}).filter(
    (m) => m.status === 'present',
  ).length;

  return (
    <section aria-labelledby="voice-title" className="flex flex-col gap-3">
      <div>
        <h2 id="voice-title" className="font-semibold">
          {t('training.voice.title')}
        </h2>
        <p className="mt-1 max-w-[65ch] text-sm text-ink-muted">{t('training.voice.intro')}</p>
      </div>
      <TextAreaField
        label={t('training.voice.transcript')}
        value={text}
        onChange={(v) => setText(v)}
        rows={3}
        lang={lang === 'hi' ? 'hi' : 'en'}
      />
      <div className="flex flex-wrap items-center gap-2">
        {Ctor ? (
          listening ? (
            <Button
              variant="secondary"
              icon={<Square aria-hidden className="size-4" />}
              onClick={() => rec.current?.stop()}
            >
              {t('training.voice.stop')}
            </Button>
          ) : (
            <Button variant="secondary" icon={<Mic aria-hidden className="size-4" />} onClick={listen}>
              {t('training.voice.start')}
            </Button>
          )
        ) : (
          <p className="text-sm text-ink-muted">{t('training.voice.unsupported')}</p>
        )}
        {listening && (
          <span role="status" className="text-sm text-action">
            {t('training.voice.listening')}
          </span>
        )}
        <Button loading={busy} disabled={!text.trim() || listening} onClick={() => void parse()}>
          {t('training.voice.parse')}
        </Button>
      </div>
      {result && (
        <div
          role="status"
          className="rounded-[var(--radius-card)] border border-line bg-sunken px-4 py-3 text-sm"
        >
          {nothing ? (
            <p>{t('training.voice.notFound')}</p>
          ) : (
            <>
              <p className="font-medium">{t('training.voice.filledTitle')}</p>
              <ul className="mt-1 list-disc ps-5">
                {filled.includes('minutes') && (
                  <li>{t('training.voice.filled.minutes', { value: result.draft.minutes })}</li>
                )}
                {filled.includes('rpe') && (
                  <li>{t('training.voice.filled.rpe', { value: result.draft.rpe })}</li>
                )}
                {filled.includes('typeTags') && (
                  <li>
                    {t('training.voice.filled.typeTags', {
                      value: result.draft.typeTags.map((c) => area('session_type', c)).join(', '),
                    })}
                  </li>
                )}
                {filled.includes('marks') && (
                  <li>{t('training.voice.filled.marks', { count: result.applied.marked.length })}</li>
                )}
                {filled.includes('allPresent') && <li>{t('training.voice.filled.allPresent')}</li>}
              </ul>
            </>
          )}
          {result.draft.ambiguous.map((a) => (
            <p key={a.heard} className="mt-2">
              {t('training.voice.ambiguous', { heard: a.heard })} {a.athleteIds.map(name).join(' / ')}
            </p>
          ))}
          {result.draft.injuries.map((i) => (
            <p key={`${i.athleteId}-${i.heard}`} className="mt-2">
              {t('training.voice.injury', {
                name: name(i.athleteId),
                area: area('body_area', i.bodyArea) || '—',
              })}
            </p>
          ))}
          {result.applied.blocked.map((id) => (
            <p key={id} className="mt-2">
              {name(id)}: {t('training.roster.noConsent')}
            </p>
          ))}
          {result.draft.presentCount !== null && result.draft.presentCount !== presentNow && (
            <p className="mt-2 font-medium">
              {t('training.voice.countCheck', { said: result.draft.presentCount, marked: presentNow })}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
