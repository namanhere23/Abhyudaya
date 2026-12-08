import { useTranslation } from 'react-i18next';
import type { RosterEntry } from '@khel/api-client';
import { rosterCounts, type AppliedDraft, type SessionDraftState, type VoiceDraft } from '@khel/core';
import { pick, useLang } from '../registry/shared';
import { useCodeLabel } from './shared';

export function SessionDraftSummary({
  result,
  roster,
  marks,
}: {
  result: { applied: AppliedDraft; draft: VoiceDraft; providerLabel?: string };
  roster: RosterEntry[];
  marks: SessionDraftState['marks'];
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const area = useCodeLabel();
  const name = (id: string) => {
    const r = roster.find((x) => x.id === id);
    return r ? pick(lang, r.nameEn, r.nameHi) : id;
  };
  const filled = result.applied.filled;
  const counts = rosterCounts(marks, roster);
  const mentionsAttendance =
    result.draft.allPresent ||
    result.draft.marks.length > 0 ||
    result.draft.presentCount !== null ||
    result.draft.absentCount !== null;

  return (
    <div className="flex flex-col gap-1 border-t border-line pt-3 text-sm">
      {result.providerLabel && <p>{t(result.providerLabel)}</p>}
      {filled.length > 0 && (
        <>
          <p className="font-medium">{t('training.voice.filledTitle')}</p>
          <ul className="mt-1 list-disc ps-5">
            {filled.includes('minutes') && (
              <li>{t('training.voice.filled.minutes', { value: result.draft.minutes })}</li>
            )}
            {filled.includes('rpe') && <li>{t('training.voice.filled.rpe', { value: result.draft.rpe })}</li>}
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
      {mentionsAttendance && (
        <p className="mt-2 font-medium tabular">{t('training.voice.chatUi.roster', counts)}</p>
      )}
    </div>
  );
}
