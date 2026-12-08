import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, NetworkError, type RosterEntry, type VoiceVocabularyDto } from '@khel/api-client';
import {
  applyVoiceDraft,
  numericVoiceReply,
  parseVoiceLog,
  resolveSpokenName,
  rosterCounts,
  VOICE_TRANSCRIPT_MAX_LENGTH,
  type AppliedDraft,
  type VoiceDraft,
  type VoiceReplyField,
} from '@khel/core';
import { useSession } from '../../lib/session';
import { fmtDate } from '../../lib/format';
import { pick, todayIso, useLang } from '../registry/shared';
import {
  checkSpokenAttendance,
  emptyAttendance,
  nextQuestion,
  spokenSchedule,
  type AttendanceNotes,
  type ChatField,
  type ChatState,
  type Schedule,
} from './session-chat';

export interface ChatProps {
  squadId: string;
  roster: RosterEntry[];
  state: ChatState;
  vocabulary?: VoiceVocabularyDto;
  known: ReadonlySet<ChatField>;
  onApply: (applied: AppliedDraft, draft: VoiceDraft, schedule: Schedule, fields: ChatField[]) => void;
}
type Result = { applied: AppliedDraft; draft: VoiceDraft; providerLabel?: string };
type Turn = { coach: string; assistant: string };
const yes = /^(?:yes|yes please|correct|haan|han|ji|हाँ|हां|जी)[.!। ]*$/iu;
const no = /^(?:no|nope|nahi|nahin|नहीं)[.!। ]*$/iu;
const skip = /^(?:skip|none|unknown|no type|no start time|छोड़ें|पता नहीं)[.!। ]*$/iu;
const blankVocabulary = { sessionTypes: [], absenceReasons: [], bodyAreas: [], rpeAnchors: [] };
const emptyDraft = () => parseVoiceLog('', [], blankVocabulary);

export function useSessionChat({ squadId, roster, state, vocabulary, known, onApply }: ChatProps) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [notes, setNotes] = useState<AttendanceNotes>(emptyAttendance);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [unparsed, setUnparsed] = useState(false);
  const active = turns.length > 0;
  const eligible = roster.filter((r) => r.canRecord);
  const counts = rosterCounts(state.marks, eligible);
  const kind = active ? nextQuestion(state, known, notes, roster) : null;
  const unresolved = notes.ambiguous[0];
  const request = useRef<AbortController | null>(null);
  const current = useRef(state);
  useLayoutEffect(() => {
    current.current = state;
  }, [state]);
  useEffect(() => () => request.current?.abort(), []);
  const key = (suffix: string, args: Record<string, string | number> = {}) =>
    t('training.voice.chat.' + suffix, args);
  const conflictIds = notes.groupConflict.filter(
    (id) => state.marks[id] && state.marks[id]!.status !== 'present',
  );
  const target = {
    count: counts.unmarked,
    total: eligible.length,
    reported: [
      ...(notes.present === null ? [] : [key('saidPresent', { count: notes.present })]),
      ...(notes.absent === null ? [] : [key('saidAway', { count: notes.absent })]),
    ].join(', '),
    marked: counts.present,
    away: counts.away,
    names: eligible
      .filter((r) => conflictIds.includes(r.id))
      .map((r) => pick(lang, r.nameEn, r.nameHi))
      .join(', '),
    present: notes.present ?? '—',
    absent: notes.absent ?? '—',
    heard: unresolved?.heard ?? '',
    date: fmtDate(state.sessionDate || todayIso()),
    time: state.startTime,
  };
  const prompt = kind
    ? key(
        kind === 'attendance' && (notes.present !== null || notes.absent !== null) ? 'attendanceCount' : kind,
        target,
      )
    : null;
  const question = unparsed ? [key('unclear'), prompt].filter(Boolean).join(' ') : prompt;
  const allAction = key('markRemaining', target);
  const useCounts = key('useRoster');
  const dropName = key('dropName');
  const useDate = key('useDate', target);
  const useStart = key('useStart', target);
  const noStart = key('noStart');
  const noType = key('noType');
  const changePresent = key('changePresent');
  const keepDraft = key('keepDraft');
  const leaveUnmarked = key('leaveUnmarked');
  const candidates = unresolved ? eligible.filter((r) => unresolved.athleteIds.includes(r.id)) : [];
  const candidateLabel = (r: RosterEntry) => pick(lang, r.nameEn, r.nameHi) + ' · ' + r.humanId;
  const types = vocabulary?.sessionTypes ?? [];
  const typeLabel = (row: (typeof types)[number]) => (lang === 'hi' ? row[2] : row[1]);
  const labels: string[] = [];
  if (kind === 'name') {
    if (unresolved?.status) labels.push(...candidates.map(candidateLabel));
    labels.push(dropName);
  }
  if (
    kind === 'confirmAll' ||
    (kind === 'attendance' &&
      (notes.present === null || notes.present === counts.present + counts.unmarked) &&
      (notes.absent === null || notes.absent === counts.away))
  )
    labels.push(allAction);
  if (kind === 'countConflict') labels.push(useCounts);
  if (kind === 'attendance' || kind === 'confirmAll') labels.push(leaveUnmarked);
  if (kind === 'groupConflict') labels.push(changePresent, useCounts);
  if (!kind && unparsed) labels.push(keepDraft);
  if (kind === 'type') labels.push(...types.map(typeLabel), noType);
  if (kind === 'date') labels.push(useDate);
  if (kind === 'start') labels.push(...(state.startTime ? [useStart] : []), noStart);

  const send = async (message: string): Promise<boolean> => {
    const text = message.trim();
    if (request.current || !text || text.length > VOICE_TRANSCRIPT_MAX_LENGTH) return false;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      let draft = emptyDraft();
      let providerLabel: string | undefined;
      const fields: ChatField[] = [];
      let schedule = spokenSchedule(text, todayIso());
      const next = { ...notes, ambiguous: [...notes.ambiguous] };
      const choice = labels.includes(text);
      let understood = true;
      const exact = kind === 'name' && unresolved?.status ? resolveSpokenName(text, eligible) : [];
      const named =
        candidates.find((r) => candidateLabel(r) === text) ??
        (exact.length === 1
          ? eligible.find((r) => r.id === exact[0] && (!candidates.length || candidates.includes(r)))
          : undefined);
      const type =
        kind === 'type' ? types.find((r) => typeLabel(r).toLowerCase() === text.toLowerCase()) : undefined;
      if ((kind === 'attendance' || kind === 'confirmAll') && (text === leaveUnmarked || skip.test(text))) {
        next.leaveUnmarked = true;
        next.present = null;
        next.absent = null;
      } else if (kind === 'groupConflict' && (text === changePresent || yes.test(text))) {
        draft.marks = conflictIds.map((athleteId) => ({
          athleteId,
          status: 'present',
          reason: null,
          heard: text,
        }));
        next.groupConflict = [];
      } else if (kind === 'groupConflict' && (text === useCounts || no.test(text))) {
        next.groupConflict = [];
        next.present = null;
        next.absent = null;
      } else if (!kind && unparsed && text === keepDraft) {
        schedule = {};
      } else if ((choice && text === allAction) || (kind === 'confirmAll' && yes.test(text))) {
        draft.allPresent = true;
      } else if (
        (kind === 'confirmAll' && no.test(text)) ||
        (kind === 'countConflict' && text === useCounts)
      ) {
        next.present = null;
        next.absent = null;
      } else if (kind === 'name' && text === dropName) {
        next.ambiguous.shift();
      } else if (named && unresolved?.status) {
        draft.marks.push({
          athleteId: named.id,
          status: unresolved.status,
          reason: unresolved.reason ?? null,
          heard: text,
        });
        next.ambiguous.shift();
      } else if (kind === 'date' && (text === useDate || yes.test(text))) {
        schedule = { sessionDate: current.current.sessionDate || todayIso() };
      } else if (
        kind === 'start' &&
        ((state.startTime && (text === useStart || yes.test(text))) || text === noStart || skip.test(text))
      ) {
        schedule = { startTime: text === noStart || skip.test(text) ? '' : current.current.startTime };
      } else if (kind === 'type' && (text === noType || skip.test(text))) {
        fields.push('type');
      } else if (type) {
        draft.typeTags = [type[0]];
      } else if (
        (kind === 'date' && schedule.sessionDate && /^(?:[\d०-९/-]+|today|aaj|आज|yesterday)$/iu.test(text)) ||
        (kind === 'start' && schedule.startTime && /^[\d०-९: .apm]+$/iu.test(text))
      ) {
        // The entire reply is an explicit date or time. It cannot also supply minutes or effort.
      } else {
        let fromRules = true;
        const replyTo: VoiceReplyField | undefined =
          kind === 'minutes' || kind === 'rpe' || kind === 'type'
            ? kind
            : kind === 'name' || kind === 'confirmAll' || kind === 'attendance' || kind === 'countConflict'
              ? 'attendance'
              : undefined;
        try {
          const response = await client.training.voice.parse(
            squadId,
            text,
            controller.signal,
            !!vocabulary?.metaAvailable,
            replyTo,
          );
          draft = response;
          fromRules = response.parser === 'rules';
          if (vocabulary?.metaAvailable)
            providerLabel =
              response.parser === 'meta' ? 'training.voice.metaDraft' : 'training.voice.rulesDraft';
        } catch (err) {
          const unavailable =
            err instanceof NetworkError || (err instanceof ApiError && [502, 503, 504].includes(err.status));
          if (!unavailable || !vocabulary || controller.signal.aborted) throw err;
          draft = parseVoiceLog(text, roster, vocabulary, replyTo);
          if (vocabulary.metaAvailable) providerLabel = 'training.voice.rulesDraft';
        }
        if (controller.signal.aborted) return false;
        const number = numericVoiceReply(text, replyTo);
        if (number !== null && (replyTo === 'rpe' || replyTo === 'minutes')) {
          if (draft[replyTo] !== number && vocabulary?.metaAvailable)
            providerLabel = 'training.voice.rulesDraft';
          draft = { ...emptyDraft(), [replyTo]: number, filled: [replyTo] };
        }
        if (
          kind === 'name' &&
          unresolved &&
          draft.marks.some(
            (m) => !unresolved.athleteIds.length || unresolved.athleteIds.includes(m.athleteId),
          )
        )
          next.ambiguous.shift();
        checkSpokenAttendance(draft, text, roster, fromRules);
        understood = !!(
          draft.allPresent ||
          draft.presentCount !== null ||
          draft.absentCount !== null ||
          draft.marks.length ||
          draft.injuries.length ||
          draft.ambiguous.length ||
          draft.minutes !== null ||
          draft.rpe !== null ||
          draft.typeTags.length ||
          Object.keys(schedule).length
        );
      }
      for (const a of draft.ambiguous)
        if (!next.ambiguous.some((x) => x.heard === a.heard)) next.ambiguous.push(a);
      if (draft.presentCount !== null) next.present = draft.presentCount;
      if (draft.absentCount !== null) next.absent = draft.absentCount;
      if (draft.presentCount !== null || draft.absentCount !== null || draft.allPresent || draft.marks.length)
        next.leaveUnmarked = false;
      const latest = current.current;
      // A blanket mark must agree with the stated headcounts and must leave unresolved people open.
      if (draft.allPresent) {
        if (
          !choice &&
          !(kind === 'confirmAll' && yes.test(text)) &&
          !/\b(?:else|rest|remaining|baaki|baki)\b|बाकी/iu.test(text)
        ) {
          next.groupConflict = eligible
            .filter(
              (r) =>
                latest.marks[r.id] &&
                latest.marks[r.id]!.status !== 'present' &&
                !draft.marks.some((m) => m.athleteId === r.id) &&
                !next.ambiguous.some((a) => a.athleteIds.includes(r.id)),
            )
            .map((r) => r.id);
        }
        const projected = applyVoiceDraft(latest, { ...draft, ambiguous: next.ambiguous }, roster);
        const total = rosterCounts(projected.state.marks, eligible);
        if (
          next.ambiguous.some((a) => !a.athleteIds.length) ||
          (next.present !== null && next.present !== total.present) ||
          (next.absent !== null && next.absent !== total.away)
        )
          draft.allPresent = false;
      }
      const applied = applyVoiceDraft(latest, { ...draft, ambiguous: next.ambiguous }, roster);
      if (draft.minutes !== null) fields.push('minutes');
      if (draft.rpe !== null) fields.push('rpe');
      if (draft.typeTags.length) fields.push('type');
      if (schedule.sessionDate) fields.push('date');
      if (schedule.startTime !== undefined) fields.push('start');
      onApply(applied, draft, schedule, fields);
      setResult({ applied, draft, providerLabel });
      setNotes(next);
      setUnparsed(!understood);
      setTurns((history) => [...history, { assistant: question ?? '', coach: text }]);
      return true;
    } catch (err) {
      if (!controller.signal.aborted)
        setError(
          err instanceof ApiError && err.status === 403 ? 'errors.forbidden' : 'training.voice.parseFailed',
        );
      return false;
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  return {
    active,
    turns,
    question,
    choices: labels.map((label) => ({ label, value: label })),
    send,
    busy,
    error,
    result,
  };
}
