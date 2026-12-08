import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic, Square } from 'lucide-react';
import { ApiError, NetworkError, type RosterEntry, type VoiceVocabularyDto } from '@khel/api-client';
import {
  applyVoiceDraft,
  parseVoiceLog,
  VOICE_TRANSCRIPT_MAX_LENGTH,
  type AppliedDraft,
  type SessionDraftState,
  type VoiceDraft,
} from '@khel/core';
import { Button } from '../../components/ui/Button';
import { useSession } from '../../lib/session';
import { Field, Select, Textarea } from '../../components/ui/fields';
import { pick, useLang } from '../registry/shared';
import { useCodeLabel } from './shared';
import { useSessionDictation } from './use-session-dictation';
import { CLIP_SECONDS } from './device-dictation';

/**
 * Voice entry (FR-TRN-08): speak or type the session log, then fill the form from it. The draft only fills
 * the form; the coach checks the roster and saves. An offline draft uses the same parsing rules and
 * the squad vocabulary already loaded in the form.
 */
export function VoicePanel({
  squadId,
  roster,
  state,
  vocabulary,
  onApply,
  onBusyChange,
}: {
  squadId: string;
  roster: RosterEntry[];
  state: SessionDraftState;
  vocabulary: VoiceVocabularyDto | undefined;
  onApply: (applied: AppliedDraft, draft: VoiceDraft) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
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
  const [parseError, setParseError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusyChange(listening || busy);
    return () => onBusyChange(false);
  }, [listening, busy, onBusyChange]);
  const [result, setResult] = useState<{
    applied: AppliedDraft;
    draft: VoiceDraft;
    providerLabel?: string;
  } | null>(null);
  const request = useRef<AbortController | null>(null);
  const latestState = useRef(state);
  useLayoutEffect(() => {
    latestState.current = state;
  }, [state]);
  useEffect(() => () => request.current?.abort(), []);
  const area = useCodeLabel();

  const parse = async () => {
    if (request.current || !text || tooLong || listening) return;
    const controller = new AbortController();
    request.current = controller;
    setParseError('');
    setBusy(true);
    try {
      let draft: VoiceDraft;
      let parser = 'rules';
      try {
        const response = await client.training.voice.parse(squadId, text, controller.signal, metaEnabled);
        draft = response;
        parser = response.parser;
      } catch (err) {
        if (controller.signal.aborted) return;
        if (!(err instanceof NetworkError) || !vocabulary) throw err;
        draft = parseVoiceLog(text, roster, vocabulary); // offline: same rules on the device
      }
      if (controller.signal.aborted) return;
      const applied = applyVoiceDraft(latestState.current, draft, roster);
      const providerLabel = metaEnabled
        ? parser === 'meta'
          ? 'training.voice.metaDraft'
          : 'training.voice.rulesDraft'
        : undefined;
      setResult({ applied, draft, providerLabel });
      if (applied.filled.length) onApply(applied, draft);
    } catch (err) {
      if (!controller.signal.aborted)
        setParseError(
          err instanceof ApiError && err.status === 403 ? 'errors.forbidden' : 'training.voice.parseFailed',
        );
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const name = (id: string) => {
    const r = roster.find((x) => x.id === id);
    return r ? pick(lang, r.nameEn, r.nameHi) : id;
  };
  const filled = result?.applied.filled ?? [];
  const nothing = result && !result.draft.filled.length && !filled.length && !result.draft.ambiguous.length;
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
        {metaEnabled && (
          <p className="mt-1 max-w-[65ch] text-sm text-ink-muted">{t('training.voice.metaDraftInfo')}</p>
        )}
      </div>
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
        label={t('training.voice.transcript')}
        error={tooLong ? t('training.voice.tooLong', { limit: VOICE_TRANSCRIPT_MAX_LENGTH }) : undefined}
      >
        {({ id, invalid, describedBy }) => (
          <Textarea
            id={id}
            rows={3}
            lang={locale}
            value={speech.text}
            readOnly={listening || busy}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            onChange={(e) => {
              speech.edit(e.target.value);
              setParseError('');
              setResult(null);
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
              onClick={() => {
                setParseError('');
                setResult(null);
                speech.start(locale);
              }}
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
        <Button loading={busy} disabled={!text || tooLong || listening} onClick={() => void parse()}>
          {t('training.voice.parse')}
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
      {parseError && (
        <p role="alert" className="text-sm text-danger">
          {t(parseError)}
        </p>
      )}
      {result && (
        <div
          role="status"
          className="rounded-[var(--radius-card)] border border-line bg-sunken px-4 py-3 text-sm"
        >
          {result.providerLabel && <p>{t(result.providerLabel)}</p>}
          {nothing ? (
            <p>{t('training.voice.notFound')}</p>
          ) : (
            filled.length > 0 && (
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
                  {result.applied.marked.map((id) => (
                    <li key={id}>
                      {name(id)} · {t(`training.status.${result.applied.state.marks[id]!.status}`)}
                    </li>
                  ))}
                  {filled.includes('allPresent') && <li>{t('training.voice.filled.allPresent')}</li>}
                </ul>
              </>
            )
          )}
          {result.draft.ambiguous.map((a) => (
            <p key={a.heard} className="mt-2">
              {t(a.athleteIds.length ? 'training.voice.ambiguous' : 'training.voice.unmatched', {
                heard: a.heard,
              })}{' '}
              {a.athleteIds.map(name).join(' / ')}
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
          {result.draft.presentCount !== null && (
            <p className="mt-2 font-medium">
              {result.draft.presentCount === presentNow
                ? t('training.voice.reportedPresent', { count: presentNow })
                : t('training.voice.countCheck', { said: result.draft.presentCount, marked: presentNow })}
            </p>
          )}
          {result.draft.absentCount !== null && (
            <p className="mt-2">{t('training.voice.reportedAbsent', { count: result.draft.absentCount })}</p>
          )}
        </div>
      )}
    </section>
  );
}
