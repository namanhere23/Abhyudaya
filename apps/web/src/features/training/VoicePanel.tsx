import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic, Send, Square } from 'lucide-react';
import { VOICE_TRANSCRIPT_MAX_LENGTH } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { useSession } from '../../lib/session';
import { Field, Select, Textarea } from '../../components/ui/fields';
import { useLang } from '../registry/shared';
import { useSessionDictation } from './use-session-dictation';
import { CLIP_SECONDS } from './device-dictation';
import { useSessionChat, type ChatProps } from './use-session-chat';
import { SessionChatThread } from './SessionChatThread';
import { SessionDraftSummary } from './SessionDraftSummary';

export function VoicePanel({
  onBusyChange,
  loadingVocabulary,
  ...props
}: ChatProps & { onBusyChange: (busy: boolean) => void; loadingVocabulary: boolean }) {
  const { squadId, vocabulary, roster } = props;
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const chat = useSessionChat(props);
  const { active, busy, question } = chat;
  const metaEnabled = vocabulary?.metaAvailable === true;
  const speech = useSessionDictation(
    metaEnabled
      ? (audio, locale, signal) => client.training.voice.transcribe(squadId, audio, locale, signal)
      : undefined,
  );
  const [spokenLanguage, setSpokenLanguage] = useState<string | null>(null);
  const locale = spokenLanguage ?? (lang === 'hi' ? 'hi-IN' : 'en-IN');
  const listening = speech.phase !== 'idle';
  const text = speech.text.trim();
  const tooLong = text.length > VOICE_TRANSCRIPT_MAX_LENGTH;
  const pending = listening || busy || Boolean(text) || (active && question !== null);
  useEffect(() => {
    onBusyChange(pending);
    return () => onBusyChange(false);
  }, [pending, onBusyChange]);

  async function send(message: string) {
    if (!message || message.length > VOICE_TRANSCRIPT_MAX_LENGTH || listening || busy || loadingVocabulary)
      return;
    if (await chat.send(message)) speech.edit('');
  }

  return (
    <section aria-labelledby="voice-title" className="flex flex-col gap-3">
      <div>
        <h2 id="voice-title" className="font-semibold">
          {t('training.voice.chatUi.title')}
        </h2>
        {!active && (
          <p className="mt-1 max-w-[65ch] text-sm text-ink-muted">{t('training.voice.chatUi.intro')}</p>
        )}
        {metaEnabled && (
          <p className="mt-1 max-w-[65ch] text-sm text-ink-muted">{t('training.voice.chatUi.metaInfo')}</p>
        )}
      </div>
      {active && (
        <SessionChatThread
          turns={chat.turns}
          question={question}
          choices={chat.choices}
          reply={(value) => void send(value)}
          disabled={busy || loadingVocabulary || listening || Boolean(text)}
        />
      )}
      {speech.available && (
        <Field label={t('training.voice.language')}>
          {({ id }) => (
            <Select
              id={id}
              value={locale}
              disabled={listening || busy}
              onChange={(e) => setSpokenLanguage(e.target.value)}
            >
              <option value="hi-IN">{t('training.voice.hindiHinglish')}</option>
              <option value="en-IN">{t('training.voice.englishIndia')}</option>
            </Select>
          )}
        </Field>
      )}
      <Field
        label={t(active ? 'training.voice.chatUi.reply' : 'training.voice.transcript')}
        error={tooLong ? t('training.voice.tooLong', { limit: VOICE_TRANSCRIPT_MAX_LENGTH }) : undefined}
      >
        {({ id, invalid, describedBy }) => (
          <Textarea
            id={id}
            rows={active ? 2 : 3}
            lang={locale}
            value={speech.text}
            readOnly={listening || busy}
            aria-invalid={invalid}
            aria-describedby={
              [active && 'session-chat-question', describedBy].filter(Boolean).join(' ') || undefined
            }
            aria-keyshortcuts={active ? 'Enter' : 'Control+Enter Meta+Enter'}
            onChange={(e) => speech.edit(e.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                (active || event.ctrlKey || event.metaKey) &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void send(text);
              }
            }}
          />
        )}
      </Field>
      {speech.useMeta && !listening && (
        <p className="text-sm text-ink-muted">{t('training.voice.metaMicInfo', { seconds: CLIP_SECONDS })}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {speech.available ? (
          listening ? (
            <Button
              variant="secondary"
              icon={<Square aria-hidden className="size-4" />}
              onClick={speech.stop}
              disabled={speech.phase === 'stopping'}
            >
              {t(
                (speech.useDevice || speech.useMeta) && speech.phase !== 'recording'
                  ? 'common.cancel'
                  : 'training.voice.stop',
              )}
            </Button>
          ) : (
            <Button
              variant="secondary"
              disabled={busy}
              icon={<Mic aria-hidden className="size-4" />}
              onClick={() => speech.start(locale)}
            >
              {t(
                speech.useMeta
                  ? 'training.voice.recordWithMeta'
                  : speech.useDevice
                    ? speech.deviceReady
                      ? 'training.voice.recordOnDevice'
                      : 'training.voice.prepareDevice'
                    : 'training.voice.start',
              )}
            </Button>
          )
        ) : (
          <p className="text-sm text-ink-muted">
            {t(window.isSecureContext === false ? 'training.voice.secure' : 'training.voice.unsupported')}
          </p>
        )}
        {listening && (
          <span role="status" className="text-sm text-action">
            {t(
              speech.useMeta && speech.phase === 'transcribing'
                ? 'training.voice.metaTranscribing'
                : speech.useMeta && speech.phase === 'recording'
                  ? 'training.voice.metaRecording'
                  : `training.voice.${speech.phase}`,
              { seconds: CLIP_SECONDS },
            )}
          </span>
        )}
        <Button
          icon={active ? <Send aria-hidden className="size-4" /> : undefined}
          loading={busy}
          disabled={!text || tooLong || listening || loadingVocabulary}
          onClick={() => void send(text)}
        >
          {t(active ? 'training.voice.chatUi.send' : 'training.voice.parse')}
        </Button>
      </div>
      {speech.chooseMeta && !listening && (
        <button
          type="button"
          disabled={busy}
          className="self-start text-sm text-action underline"
          onClick={speech.chooseMeta}
        >
          {t('training.voice.useMeta')}
        </button>
      )}
      {speech.chooseDevice && !listening && (
        <button
          type="button"
          disabled={busy}
          className="self-start text-sm text-action underline"
          onClick={speech.chooseDevice}
        >
          {t('training.voice.chooseDevice')}
        </button>
      )}
      {speech.useDevice && !listening && (
        <div className="text-sm text-ink-muted">
          <p>
            {t(speech.deviceReady ? 'training.voice.deviceReady' : 'training.voice.deviceInfo', {
              seconds: CLIP_SECONDS,
            })}
          </p>
          {speech.retryBrowser && (
            <button
              type="button"
              disabled={busy}
              className="mt-1 text-action underline"
              onClick={speech.retryBrowser}
            >
              {t('training.voice.useBrowser')}
            </button>
          )}
        </div>
      )}
      {speech.error === 'training.voice.deviceOffered' ? (
        <p role="status" className="text-sm text-ink-muted">
          {t(speech.error)}
        </p>
      ) : (
        speech.error && (
          <p role="alert" className="text-sm text-danger">
            {t(speech.error)}
          </p>
        )
      )}
      {chat.error && (
        <p role="alert" className="text-sm text-danger">
          {t(chat.error)}
        </p>
      )}
      {chat.result && <SessionDraftSummary result={chat.result} roster={roster} marks={props.state.marks} />}
    </section>
  );
}
