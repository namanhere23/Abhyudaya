import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Modal, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  allowsPurpose,
  applyVoiceDraft,
  ATTENDANCE_STATUSES,
  markForReason,
  marksToSave,
  parseVoiceLog,
  sessionLoad,
  trainingSessionPayloadSchema,
  uuidv7,
  type AppliedDraft,
  type AttendanceStatus,
  type MarkState,
  type VoiceDraft,
} from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import { Badge, Button, Card, Chip, Field, Row, Screen, SectionTitle, SwitchRow, T } from '../components/ui';
import { displayName, fmtDate, fmtNumber, todayIst } from '../lib/format';
import { codesOf, vocabularyFrom } from '../lib/training';
import { attendanceFor, squadAthletes, squads, type Athlete, type Session } from '../offline/repos';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { haptic } from '../lib/haptics';

const RPE_VALUES = Array.from({ length: 11 }, (_, i) => i);

/** Attendance is development monitoring: without that consent the server refuses the mark (FR-REG-08). */
const canMark = (a: Athlete) => allowsPurpose(a.consentPurposes);

const sameMark = (a: MarkState | undefined, b: MarkState | undefined) =>
  !!a && !!b && a.status === b.status && (a.reason ?? null) === (b.reason ?? null);

/**
 * Record (or edit) a training session and its attendance, entirely on the phone. Saving writes locally and
 * queues the changes; the sync engine sends them when there is a network. A spoken or typed log fills the
 * form with the same parser the server uses, so voice entry works offline too (FR-TRN-08).
 */
export function RecordSessionScreen({
  sessionId,
  squadId: initialSquad,
  minutes: initialMinutes,
  onDone,
}: {
  sessionId?: string;
  squadId?: string;
  minutes?: number;
  onDone: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { c } = useTheme();
  const { store, afterWrite, setting, reference } = useApp();
  const mySquads = useLive((s) => squads(s), []);
  const existing = useLive(
    (s) => (sessionId ? s.get<Session>('training_sessions', sessionId) : Promise.resolve(null)),
    [sessionId],
  );
  const [squadId, setSquadId] = useState<string | null>(null);
  const [minutes, setMinutes] = useState('');
  const [rpe, setRpe] = useState<number | null>(null);
  const [typeTags, setTypeTags] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [marks, setMarks] = useState<Record<string, MarkState>>({});
  const [loaded, setLoaded] = useState<Record<string, MarkState & { rpe: number | null }>>({});
  // Pass-around mode (FR-TRN-03): each athlete present may give their own effort.
  const [passAround, setPassAround] = useState(false);
  const [efforts, setEfforts] = useState<Record<string, number | null>>({});
  const [picking, setPicking] = useState<string | null>(null);
  const [voiceText, setVoiceText] = useState('');
  const [voice, setVoice] = useState<{ applied: AppliedDraft; draft: VoiceDraft } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [initialised, setInitialised] = useState(false);
  const defaultsFor = useRef<string | null>(null);

  const squad = mySquads?.find((q) => q.id === squadId) ?? null;
  const roster = useLive((s) => (squadId ? squadAthletes(s, squadId) : Promise.resolve([])), [squadId]);
  const anchors = (setting<[number, string, string][]>('training.rpe_anchors') ?? []).reduce<
    Record<number, string>
  >((acc, [v, en, hi]) => ({ ...acc, [v]: lang === 'hi' ? hi : en }), {});
  const sessionTypes = codesOf(reference, 'session_type');
  const reasonCodes = codesOf(reference, 'absence_reason');
  const label = (r: { labelEn: string; labelHi: string }) => (lang === 'hi' ? r.labelHi : r.labelEn);

  // Fill the form once: from the session being edited, or the chosen (or first) squad for a new one.
  useEffect(() => {
    if (initialised || !mySquads || existing === undefined || !store) return;
    void (async () => {
      if (existing) {
        setSquadId(existing.squadId);
        setMinutes(String(existing.actualMinutes));
        setRpe(existing.squadRpe);
        setTypeTags(existing.typeTags ?? []);
        setNotes(existing.notes ?? '');
        const prior = await attendanceFor(store, existing.id);
        const byAthlete = Object.fromEntries(
          prior.map((m) => [m.athleteId, { status: m.status as AttendanceStatus, reason: m.reason ?? null }]),
        );
        const own = Object.fromEntries(prior.map((m) => [m.athleteId, m.rpe ?? null]));
        setMarks(byAthlete);
        setLoaded(
          Object.fromEntries(
            prior.map((m) => [m.athleteId, { ...byAthlete[m.athleteId]!, rpe: m.rpe ?? null }]),
          ),
        );
        setEfforts(own);
        setPassAround(Object.values(own).some((e) => e !== null));
      } else {
        const chosen = mySquads.find((q) => q.id === initialSquad) ?? mySquads[0];
        if (chosen) setSquadId(chosen.id);
        if (initialMinutes) setMinutes(String(initialMinutes));
      }
      setInitialised(true);
    })();
  }, [initialised, mySquads, existing, store, initialSquad, initialMinutes]);

  // New sessions start from the institution's attendance default (present or unmarked), once per squad.
  useEffect(() => {
    if (!roster || existing || !squad || defaultsFor.current === squad.id) return;
    defaultsFor.current = squad.id;
    setMarks(
      Object.fromEntries(
        squad.defaultPresent
          ? roster.filter(canMark).map((a) => [a.id, { status: 'present' as const, reason: null }])
          : [],
      ),
    );
  }, [roster, squad, existing]);

  const load = useMemo(
    () => (rpe !== null && minutes ? sessionLoad(rpe, Number(minutes)) : null),
    [rpe, minutes],
  );

  function fillFromVoice() {
    const people = (roster ?? []).map((a) => ({
      id: a.id,
      nameEn: a.nameEn,
      nameHi: a.nameHi,
      canRecord: canMark(a),
    }));
    const draft = parseVoiceLog(voiceText, people, vocabularyFrom(reference));
    const applied = applyVoiceDraft(
      { actualMinutes: Number(minutes) || 0, squadRpe: rpe ?? 0, typeTags, marks },
      draft,
      people,
    );
    if (applied.filled.includes('minutes')) setMinutes(String(applied.state.actualMinutes));
    if (applied.filled.includes('rpe')) setRpe(applied.state.squadRpe);
    setTypeTags(applied.state.typeTags);
    setMarks(applied.state.marks);
    setVoice({ applied, draft });
  }

  async function save() {
    if (!store || !squadId) return;
    const payload = {
      id: existing?.id ?? uuidv7(),
      squadId,
      sessionDate: existing?.sessionDate ?? todayIst(),
      actualMinutes: Number(minutes),
      squadRpe: rpe ?? -1,
      typeTags,
      notes: notes.trim() || null,
      source: voice ? ('voice' as const) : ('manual' as const),
    };
    const parsed = trainingSessionPayloadSchema.safeParse(payload);
    if (!parsed.success || !minutes) {
      setError(
        parsed.success || parsed.error.issues.some((i) => i.path[0] === 'actualMinutes') || !minutes
          ? t('mobile.session.minutesInvalid')
          : t('errors.validation'),
      );
      return;
    }
    setSaving(true);
    try {
      await store.write('training_session', {
        ...parsed.data,
        load: sessionLoad(parsed.data.squadRpe, parsed.data.actualMinutes),
      });
      const markable = new Set((roster ?? []).filter(canMark).map((a) => a.id));
      // Only changed marks (status, reason or own effort) are sent.
      for (const mark of marksToSave(loaded, marks, passAround ? efforts : {}, parsed.data.squadRpe)) {
        if (!markable.has(mark.athleteId)) continue; // consent missing or withdrawn since the mark was made
        await store.write('attendance', {
          id: uuidv7(),
          sessionId: parsed.data.id,
          athleteId: mark.athleteId,
          status: mark.status,
          reason: mark.reason,
          rpe: mark.rpe,
        });
      }
      afterWrite();
      haptic.success();
      Alert.alert(t('mobile.session.title'), t('mobile.session.saved'));
      onDone();
    } finally {
      setSaving(false);
    }
  }

  const statusLabel = (s: AttendanceStatus) => t(`mobile.attendance.${s}`);
  const markLabel = (m: MarkState) => {
    const code = reasonCodes.find((r) => r.code === (m.reason ?? m.status));
    return code ? label(code) : statusLabel(m.status);
  };
  // Without codes from the server yet (an old reference pack), the sheet offers the statuses themselves.
  const sheetOptions = reasonCodes.length
    ? reasonCodes.map((r) => ({ key: r.code, text: label(r), mark: markForReason(r.code) }))
    : ATTENDANCE_STATUSES.filter((s) => s !== 'present' && s !== 'absent').map((s) => ({
        key: s,
        text: statusLabel(s),
        mark: { status: s, reason: null } as MarkState,
      }));
  const pickingName = picking
    ? displayName((roster ?? []).find((a) => a.id === picking) ?? { nameEn: '' }, lang)
    : '';
  const personName = (id: string) => {
    const a = (roster ?? []).find((x) => x.id === id);
    return a ? displayName(a, lang) : id;
  };
  const presentNow = Object.values(marks).filter((m) => m.status === 'present').length;

  return (
    <Screen>
      <T tone="muted">{fmtDate(existing?.sessionDate ?? todayIst())}</T>

      {mySquads && mySquads.length > 1 && !existing ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle>{t('mobile.session.squad')}</SectionTitle>
          <View
            accessibilityRole="radiogroup"
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
          >
            {mySquads.map((q) => (
              <Chip key={q.id} label={q.name} selected={q.id === squadId} onPress={() => setSquadId(q.id)} />
            ))}
          </View>
        </View>
      ) : squad ? (
        <T weight="600">{squad.name}</T>
      ) : null}

      <Card>
        <SectionTitle>{t('training.voice.title')}</SectionTitle>
        <T size="sm" tone="muted">
          {t('training.voice.intro')}
        </T>
        <Field
          label={t('training.voice.transcript')}
          value={voiceText}
          onChangeText={setVoiceText}
          multiline
        />
        <Button
          variant="secondary"
          label={t('training.voice.parse')}
          onPress={fillFromVoice}
          disabled={!voiceText.trim() || !roster}
        />
        {voice ? (
          <View accessibilityLiveRegion="polite" style={{ gap: space.xs }}>
            {voice.applied.filled.length === 0 && voice.draft.ambiguous.length === 0 ? (
              <T size="sm">{t('training.voice.notFound')}</T>
            ) : (
              <>
                <T size="sm" weight="600">
                  {t('training.voice.filledTitle')}
                </T>
                {voice.applied.filled.includes('minutes') ? (
                  <T size="sm">{t('training.voice.filled.minutes', { value: voice.draft.minutes })}</T>
                ) : null}
                {voice.applied.filled.includes('rpe') ? (
                  <T size="sm">{t('training.voice.filled.rpe', { value: voice.draft.rpe })}</T>
                ) : null}
                {voice.applied.filled.includes('typeTags') ? (
                  <T size="sm">
                    {t('training.voice.filled.typeTags', {
                      value: voice.draft.typeTags
                        .map((code) => {
                          const hit = sessionTypes.find((r) => r.code === code);
                          return hit ? label(hit) : code;
                        })
                        .join(', '),
                    })}
                  </T>
                ) : null}
                {voice.applied.filled.includes('marks') ? (
                  <T size="sm">{t('training.voice.filled.marks', { count: voice.applied.marked.length })}</T>
                ) : null}
                {voice.applied.filled.includes('allPresent') ? (
                  <T size="sm">{t('training.voice.filled.allPresent')}</T>
                ) : null}
              </>
            )}
            {voice.draft.ambiguous.map((a) => (
              <T key={a.heard} size="sm">
                {`${t('training.voice.ambiguous', { heard: a.heard })} ${a.athleteIds.map(personName).join(' / ')}`}
              </T>
            ))}
            {voice.applied.blocked.map((id) => (
              <T key={id} size="sm">{`${personName(id)}: ${t('training.roster.noConsent')}`}</T>
            ))}
            {voice.draft.presentCount !== null && voice.draft.presentCount !== presentNow ? (
              <T size="sm" weight="600">
                {t('training.voice.countCheck', { said: voice.draft.presentCount, marked: presentNow })}
              </T>
            ) : null}
          </View>
        ) : null}
      </Card>

      <Field
        label={t('mobile.session.minutes')}
        value={minutes}
        onChangeText={(v) => {
          setMinutes(v.replace(/\D/g, '').slice(0, 3));
          setError(null);
        }}
        keyboardType="number-pad"
        error={error}
      />

      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('mobile.session.rpe')}</SectionTitle>
        <View
          accessibilityRole="radiogroup"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}
        >
          {RPE_VALUES.map((v) => (
            <Chip
              key={v}
              label={String(v)}
              accessibilityLabel={anchors[v] ? `${v}, ${anchors[v]}` : String(v)}
              selected={rpe === v}
              onPress={() => setRpe(v)}
            />
          ))}
        </View>
        {rpe !== null ? (
          <T size="sm" tone="muted">
            {[
              nearestAnchor(anchors, rpe),
              load !== null ? t('mobile.session.load', { load: fmtNumber(load, lang) }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </T>
        ) : null}
      </View>

      {sessionTypes.length ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle>{t('training.sessions.types')}</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {sessionTypes.map((r) => (
              <Chip
                key={r.code}
                label={label(r)}
                selected={typeTags.includes(r.code)}
                onPress={() =>
                  setTypeTags((tags) =>
                    tags.includes(r.code) ? tags.filter((x) => x !== r.code) : [...tags, r.code],
                  )
                }
              />
            ))}
          </View>
        </View>
      ) : null}

      <Field
        label={`${t('mobile.session.notes')} (${t('common.optional')})`}
        value={notes}
        onChangeText={setNotes}
        multiline
      />

      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <SectionTitle>{t('mobile.session.attendance')}</SectionTitle>
          <Button
            variant="ghost"
            label={t('mobile.session.markAll')}
            onPress={() =>
              setMarks((m) => ({
                ...m,
                ...Object.fromEntries(
                  (roster ?? [])
                    .filter((a) => canMark(a) && !m[a.id])
                    .map((a) => [a.id, { status: 'present' as const, reason: null }]),
                ),
              }))
            }
          />
        </View>
        <Card style={{ padding: 0, gap: 0 }}>
          {(roster ?? []).map((a) => {
            const mark = marks[a.id];
            const status = mark?.status;
            const name = displayName(a, lang);
            const other = !!mark && status !== 'present' && status !== 'absent';
            return (
              <View key={a.id} style={{ paddingHorizontal: space.md }}>
                <Row
                  title={name}
                  subtitle={canMark(a) ? a.humanId : `${a.humanId} · ${t('mobile.consent.notRecorded')}`}
                  right={
                    !canMark(a) ? (
                      <Badge label={t('mobile.consent.none')} tone="watch" />
                    ) : (
                      <View
                        accessibilityRole="radiogroup"
                        accessibilityLabel={name}
                        style={{ flexDirection: 'row', gap: space.xs }}
                      >
                        <Chip
                          label="P"
                          tone="good"
                          accessibilityLabel={t('mobile.session.athleteStatus', {
                            name,
                            status: statusLabel('present'),
                          })}
                          selected={status === 'present'}
                          onPress={() =>
                            setMarks((m) => ({ ...m, [a.id]: { status: 'present', reason: null } }))
                          }
                        />
                        <Chip
                          label="A"
                          tone="danger"
                          accessibilityLabel={t('mobile.session.athleteStatus', {
                            name,
                            status: statusLabel('absent'),
                          })}
                          selected={status === 'absent'}
                          onPress={() =>
                            setMarks((m) => ({ ...m, [a.id]: { status: 'absent', reason: null } }))
                          }
                        />
                        <Chip
                          label={other ? markLabel(mark) : '…'}
                          accessibilityLabel={t('mobile.session.athleteStatus', {
                            name,
                            status: other ? markLabel(mark) : t('training.roster.more'),
                          })}
                          selected={other}
                          onPress={() => setPicking(a.id)}
                        />
                      </View>
                    )
                  }
                />
              </View>
            );
          })}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <SwitchRow
          label={t('training.passAround.toggle')}
          hint={t('training.passAround.hint')}
          value={passAround}
          onChange={(on) => {
            setPassAround(on);
            if (!on) setEfforts({});
          }}
        />
        {passAround
          ? (roster ?? [])
              .filter((a) => marks[a.id]?.status === 'present')
              .map((a) => {
                const name = displayName(a, lang);
                const own = efforts[a.id] ?? null;
                return (
                  <View key={a.id} style={{ gap: space.xs }}>
                    <T size="sm" weight="600">
                      {name}
                    </T>
                    <View
                      accessibilityRole="radiogroup"
                      accessibilityLabel={name}
                      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}
                    >
                      <Chip
                        label={t('training.passAround.squad', { value: rpe ?? '–' })}
                        selected={own === null}
                        onPress={() => setEfforts((e) => ({ ...e, [a.id]: null }))}
                      />
                      {RPE_VALUES.map((v) => (
                        <Chip
                          key={v}
                          label={String(v)}
                          accessibilityLabel={anchors[v] ? `${name}: ${v}, ${anchors[v]}` : `${name}: ${v}`}
                          selected={own === v}
                          onPress={() => setEfforts((e) => ({ ...e, [a.id]: v }))}
                        />
                      ))}
                    </View>
                  </View>
                );
              })
          : null}
      </View>

      <Button
        label={t('mobile.session.save')}
        onPress={save}
        loading={saving}
        disabled={!squadId || rpe === null}
      />

      <Modal
        visible={picking !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPicking(null)}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          onPress={() => setPicking(null)}
          style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' }}
        >
          <View style={{ backgroundColor: c.surface, padding: space.lg, gap: space.sm }}>
            <T weight="600" role="header">
              {t('training.roster.reasonFor', { name: pickingName })}
            </T>
            {sheetOptions.map((o) => (
              <Button
                key={o.key}
                variant={picking && sameMark(marks[picking], o.mark) ? 'primary' : 'secondary'}
                label={o.text}
                onPress={() => {
                  if (picking) setMarks((m) => ({ ...m, [picking]: o.mark }));
                  setPicking(null);
                }}
              />
            ))}
          </View>
        </Pressable>
      </Modal>
    </Screen>
  );
}

/** The label of the closest RPE anchor at or below the value (the scale names 0, 2, 4, …). */
function nearestAnchor(anchors: Record<number, string>, v: number): string | null {
  const keys = Object.keys(anchors)
    .map(Number)
    .filter((k) => k <= v)
    .sort((a, b) => b - a);
  return keys.length ? anchors[keys[0]!]! : null;
}
