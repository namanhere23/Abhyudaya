import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CalendarClock, CloudDownload, NotebookPen, UsersRound, WifiOff } from 'lucide-react-native';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import { SyncBadge } from '../components/sync';
import { DawnBand } from '../components/DawnBand';
import { Button, EmptyState, Row, Score, Screen, Section, Skeleton, T } from '../components/ui';
import { fmtDate, todayIst } from '../lib/format';
import { slotsOn } from '../lib/training';
import { sessionsOn, squads } from '../offline/repos';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';

export interface RecordParams {
  sessionId?: string;
  squadId?: string;
  minutes?: number;
}

/** Greeting by the hour in India (IST), whatever the phone's time zone. */
function greetingKey(now = new Date()): 'goodMorning' | 'goodAfternoon' | 'goodEvening' {
  const hour = (now.getUTCHours() + 5 + Math.floor((now.getUTCMinutes() + 30) / 60)) % 24;
  return hour < 12 ? 'goodMorning' : hour < 17 ? 'goodAfternoon' : 'goodEvening';
}

export function TodayScreen({ onRecord }: { onRecord: (params: RecordParams) => void }) {
  const { t, i18n } = useTranslation();
  const { c } = useTheme();
  const { session, status, online } = useApp();
  const today = todayIst();
  const mySquads = useLive((s) => squads(s), []);
  const sessions = useLive((s) => sessionsOn(s, today), [today]);
  const lang = i18n.language as Lang;
  const name = (lang === 'hi' && session?.nameHi) || session?.name || '';
  const firstName = name.split(' ')[0] ?? name;
  const squadName = new Map((mySquads ?? []).map((q) => [q.id, q.name]));
  const loaded = mySquads !== undefined;
  const neverSynced = !status?.lastSyncedAt;
  const recorded = sessions?.length ?? 0;
  const hasSquads = !!mySquads?.length;

  return (
    <Screen
      topInset
      footer={
        hasSquads ? (
          <Button label={t('mobile.today.recordSession')} icon={NotebookPen} onPress={() => onRecord({})} />
        ) : undefined
      }
    >
      <DawnBand title={t(`mobile.today.${greetingKey()}`, { name: firstName })} eyebrow={fmtDate(today)}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }}>
          {hasSquads ? (
            <T size="sm" weight="600" style={{ color: '#ffffff' }}>
              {t('mobile.today.squads', { count: mySquads!.length })}
            </T>
          ) : null}
          <T size="sm" style={{ color: c.railInk }}>
            {recorded ? t('mobile.today.recorded', { count: recorded }) : t('mobile.today.recordedNone')}
          </T>
        </View>
      </DawnBand>

      {!loaded ? (
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Skeleton height={132} rounded={radius.card} style={{ flex: 1 }} />
          <Skeleton height={132} rounded={radius.card} style={{ flex: 1 }} />
        </View>
      ) : null}

      {loaded && !hasSquads ? (
        <EmptyState icon={neverSynced ? (online ? CloudDownload : WifiOff) : UsersRound}>
          {neverSynced
            ? online
              ? t('mobile.today.firstSync')
              : t('mobile.today.firstSyncOffline')
            : t('mobile.today.noSquads')}
        </EmptyState>
      ) : null}

      {hasSquads ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          {mySquads!.map((q) => {
            const slots = slotsOn(q.timetable, today);
            return (
              <View
                key={q.id}
                style={{
                  flexGrow: 1,
                  flexBasis: 160,
                  gap: space.sm,
                  padding: space.lg,
                  borderRadius: radius.card,
                  borderWidth: 1,
                  borderColor: c.line,
                  backgroundColor: c.surface,
                }}
              >
                <T weight="700" numberOfLines={2}>
                  {q.name}
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.xs }}>
                  <Score size="xxl">{q.athleteCount}</Score>
                  <T size="sm" tone="muted" style={{ flexShrink: 1 }}>
                    {t('mobile.today.squadMeta', { count: q.athleteCount, place: q.institutionName })}
                  </T>
                </View>
                {slots.map((slot) => (
                  <Button
                    key={slot.start}
                    variant="secondary"
                    compact
                    icon={CalendarClock}
                    label={`${t('mobile.today.slotAction', { time: slot.start })} · ${t('mobile.today.slotMinutes', { minutes: slot.minutes })}`}
                    onPress={() => onRecord({ squadId: q.id, minutes: slot.minutes })}
                  />
                ))}
              </View>
            );
          })}
        </View>
      ) : null}

      {hasSquads ? (
        sessions?.length ? (
          <Section title={t('mobile.today.sessions')}>
            {sessions.map((s) => (
              <Row
                key={s.id}
                icon={NotebookPen}
                title={squadName.get(s.squadId) ?? '—'}
                subtitle={`${t('mobile.today.minutesRpe', { minutes: s.actualMinutes, rpe: s.squadRpe })} · ${t('mobile.today.present', { present: s.present, total: s.marked })}`}
                right={<SyncBadge state={s.sync} />}
                onPress={() => onRecord({ sessionId: s.id })}
              />
            ))}
          </Section>
        ) : (
          <Section title={t('mobile.today.sessions')}>
            <EmptyState icon={NotebookPen}>{t('mobile.today.noSessions')}</EmptyState>
          </Section>
        )
      ) : null}
    </Screen>
  );
}
