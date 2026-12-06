import { useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { allowsPurpose, ATTENDANCE_STATUSES, sessionLoad, trainingSessionPayloadSchema, uuidv7, type AttendanceStatus } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import { Badge, Button, Card, Chip, Field, Row, Screen, SectionTitle, T } from '../components/ui';
import { displayName, fmtDate, fmtNumber, todayIst } from '../lib/format';
import { attendanceFor, squadAthletes, squads, type Athlete, type Session } from '../offline/repos';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

const RPE_VALUES = Array.from({ length: 11 }, (_, i) => i);

/** Attendance is development monitoring: without that consent the server refuses the mark (FR-REG-08). */
const canMark = (a: Athlete) => allowsPurpose(a.consentPurposes);

/**
 * Record (or edit) a training session and its attendance, entirely on the phone. Saving writes locally and
 * queues the changes; the sync engine sends them when there is a network.
 */
export function RecordSessionScreen({ sessionId, onDone }: { sessionId?: string; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { c } = useTheme();
  const { store, afterWrite, setting } = useApp();
  const mySquads = useLive((s) => squads(s), []);
  const existing = useLive((s) => (sessionId ? s.get<Session>('training_sessions', sessionId) : Promise.resolve(null)), [sessionId]);
  const [squadId, setSquadId] = useState<string | null>(null);
  const [minutes, setMinutes] = useState('');
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [initialised, setInitialised] = useState(false);

  const squad = mySquads?.find((q) => q.id === squadId) ?? null;
  const roster = useLive((s) => (squadId ? squadAthletes(s, squadId) : Promise.resolve([])), [squadId]);
  const anchors = (setting<[number, string, string][]>('training.rpe_anchors') ?? []).reduce<Record<number, string>>(
    (acc, [v, en, hi]) => ({ ...acc, [v]: lang === 'hi' ? hi : en }),
    {},
  );

  // Fill the form once: from the session being edited, or the first squad for a new one.
  useEffect(() => {
    if (initialised || !mySquads || existing === undefined || !store) return;
    void (async () => {
      if (existing) {
        setSquadId(existing.squadId);
        setMinutes(String(existing.actualMinutes));
        setRpe(existing.squadRpe);
        setNotes(existing.notes ?? '');
        const prior = await attendanceFor(store, existing.id);
        setMarks(Object.fromEntries(prior.map((m) => [m.athleteId, m.status as AttendanceStatus])));
      } else if (mySquads[0]) setSquadId(mySquads[0].id);
      setInitialised(true);
    })();
  }, [initialised, mySquads, existing, store]);

  // New sessions start from the institution's attendance default (present or unmarked).
  useEffect(() => {
    if (!roster || existing || !squad) return;
    setMarks(Object.fromEntries(squad.defaultPresent ? roster.filter(canMark).map((a) => [a.id, 'present' as const]) : []));
  }, [roster, squad, existing]);

  const load = useMemo(() => (rpe !== null && minutes ? sessionLoad(rpe, Number(minutes)) : null), [rpe, minutes]);

  async function save() {
    if (!store || !squadId) return;
    const payload = {
      id: existing?.id ?? uuidv7(),
      squadId,
      sessionDate: existing?.sessionDate ?? todayIst(),
      actualMinutes: Number(minutes),
      squadRpe: rpe ?? -1,
      typeTags: [],
      notes: notes.trim() || null,
      source: 'manual' as const,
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
      await store.write('training_session', { ...parsed.data, load: sessionLoad(parsed.data.squadRpe, parsed.data.actualMinutes) });
      const prior = existing ? await attendanceFor(store, existing.id) : [];
      const before = new Map(prior.map((m) => [m.athleteId, m.status]));
      const markable = new Set((roster ?? []).filter(canMark).map((a) => a.id));
      for (const [athleteId, status] of Object.entries(marks)) {
        if (before.get(athleteId) === status) continue; // unchanged marks are not re-sent
        if (!markable.has(athleteId)) continue; // consent missing or withdrawn since the mark was made
        await store.write('attendance', { id: uuidv7(), sessionId: parsed.data.id, athleteId, status });
      }
      afterWrite();
      Alert.alert(t('mobile.session.title'), t('mobile.session.saved'));
      onDone();
    } finally {
      setSaving(false);
    }
  }

  const statusLabel = (s: AttendanceStatus) => t(`mobile.attendance.${s}`);

  return (
    <Screen>
      <T tone="muted">{fmtDate(existing?.sessionDate ?? todayIst())}</T>

      {mySquads && mySquads.length > 1 && !existing ? (
        <View style={{ gap: space.sm }}>
          <SectionTitle>{t('mobile.session.squad')}</SectionTitle>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {mySquads.map((q) => (
              <Chip key={q.id} label={q.name} selected={q.id === squadId} onPress={() => setSquadId(q.id)} />
            ))}
          </View>
        </View>
      ) : squad ? (
        <T weight="600">{squad.name}</T>
      ) : null}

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
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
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
            {[nearestAnchor(anchors, rpe), load !== null ? t('mobile.session.load', { load: fmtNumber(load, lang) }) : null]
              .filter(Boolean)
              .join(' · ')}
          </T>
        ) : null}
      </View>

      <Field label={`${t('mobile.session.notes')} (${t('common.optional')})`} value={notes} onChangeText={setNotes} multiline />

      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <SectionTitle>{t('mobile.session.attendance')}</SectionTitle>
          <Button
            variant="ghost"
            label={t('mobile.session.markAll')}
            onPress={() => setMarks(Object.fromEntries((roster ?? []).filter(canMark).map((a) => [a.id, 'present' as const])))}
          />
        </View>
        <Card style={{ padding: 0, gap: 0 }}>
          {(roster ?? []).map((a) => {
            const status = marks[a.id];
            const name = displayName(a, lang);
            return (
              <View key={a.id} style={{ paddingHorizontal: space.md }}>
                <Row
                  title={name}
                  subtitle={canMark(a) ? a.humanId : `${a.humanId} · ${t('mobile.consent.notRecorded')}`}
                  right={
                    !canMark(a) ? (
                      <Badge label={t('mobile.consent.none')} tone="watch" />
                    ) : (
                    <View accessibilityRole="radiogroup" accessibilityLabel={name} style={{ flexDirection: 'row', gap: space.xs }}>
                      <Chip
                        label="P"
                        tone="good"
                        accessibilityLabel={t('mobile.session.athleteStatus', { name, status: statusLabel('present') })}
                        selected={status === 'present'}
                        onPress={() => setMarks((m) => ({ ...m, [a.id]: 'present' }))}
                      />
                      <Chip
                        label="A"
                        tone="danger"
                        accessibilityLabel={t('mobile.session.athleteStatus', { name, status: statusLabel('absent') })}
                        selected={status === 'absent'}
                        onPress={() => setMarks((m) => ({ ...m, [a.id]: 'absent' }))}
                      />
                      <Chip
                        label={status && status !== 'present' && status !== 'absent' ? statusLabel(status) : '…'}
                        accessibilityLabel={t('mobile.session.athleteStatus', {
                          name,
                          status: status ? statusLabel(status) : '…',
                        })}
                        selected={!!status && status !== 'present' && status !== 'absent'}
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

      <Button label={t('mobile.session.save')} onPress={save} loading={saving} disabled={!squadId || rpe === null} />

      <Modal visible={picking !== null} transparent animationType="fade" onRequestClose={() => setPicking(null)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          onPress={() => setPicking(null)}
          style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' }}
        >
          <View style={{ backgroundColor: c.surface, padding: space.lg, gap: space.sm }}>
            {ATTENDANCE_STATUSES.map((s) => (
              <Button
                key={s}
                variant={picking && marks[picking] === s ? 'primary' : 'secondary'}
                label={statusLabel(s)}
                onPress={() => {
                  if (picking) setMarks((m) => ({ ...m, [picking]: s }));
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
