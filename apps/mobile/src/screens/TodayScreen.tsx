import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import { SyncBadge } from '../components/sync';
import { Button, Card, EmptyState, Row, Score, Screen, SectionTitle, T } from '../components/ui';
import { fmtDate, todayIst } from '../lib/format';
import { slotsOn } from '../lib/training';
import { sessionsOn, squads } from '../offline/repos';
import { space } from '../theme/tokens';

export interface RecordParams {
  sessionId?: string;
  squadId?: string;
  minutes?: number;
}

export function TodayScreen({ onRecord }: { onRecord: (params: RecordParams) => void }) {
  const { t, i18n } = useTranslation();
  const { session, status, online } = useApp();
  const today = todayIst();
  const mySquads = useLive((s) => squads(s), []);
  const sessions = useLive((s) => sessionsOn(s, today), [today]);
  const lang = i18n.language as Lang;
  const name = (lang === 'hi' && session?.nameHi) || session?.name || '';
  const squadName = new Map((mySquads ?? []).map((q) => [q.id, q.name]));
  const loaded = mySquads !== undefined;
  const neverSynced = !status?.lastSyncedAt;

  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        <T size="xl" weight="700" role="header">
          {t('mobile.today.greeting', { name })}
        </T>
        <T tone="muted">{fmtDate(today)}</T>
      </View>

      {loaded && mySquads.length === 0 ? (
        <Card>
          <T tone="muted">
            {neverSynced
              ? online
                ? t('mobile.today.firstSync')
                : t('mobile.today.firstSyncOffline')
              : t('mobile.today.noSquads')}
          </T>
        </Card>
      ) : null}

      {mySquads?.length ? (
        <>
          <Button label={t('mobile.today.recordSession')} onPress={() => onRecord({})} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            {mySquads.map((q) => (
              <Card key={q.id} style={{ flexGrow: 1, flexBasis: 150 }}>
                <T weight="600" numberOfLines={2}>
                  {q.name}
                </T>
                <Score size="xl">{q.athleteCount}</Score>
                <T size="sm" tone="muted">
                  {t('mobile.today.squadMeta', { count: q.athleteCount, place: q.institutionName })}
                </T>
                {slotsOn(q.timetable, today).map((slot) => (
                  <Button
                    key={slot.start}
                    variant="secondary"
                    label={`${t('training.today.logSession')} · ${t('training.today.slot', { time: slot.start, minutes: slot.minutes })}`}
                    onPress={() => onRecord({ squadId: q.id, minutes: slot.minutes })}
                  />
                ))}
              </Card>
            ))}
          </View>
        </>
      ) : null}

      <View>
        <SectionTitle>{t('mobile.today.sessions')}</SectionTitle>
        {sessions?.length ? (
          sessions.map((s) => (
            <Row
              key={s.id}
              title={squadName.get(s.squadId) ?? '—'}
              subtitle={`${t('mobile.today.minutesRpe', { minutes: s.actualMinutes, rpe: s.squadRpe })} · ${t('mobile.today.present', { present: s.present, total: s.marked })}`}
              right={<SyncBadge state={s.sync} />}
              onPress={() => onRecord({ sessionId: s.id })}
            />
          ))
        ) : (
          <EmptyState>{t('mobile.today.noSessions')}</EmptyState>
        )}
      </View>
    </Screen>
  );
}
