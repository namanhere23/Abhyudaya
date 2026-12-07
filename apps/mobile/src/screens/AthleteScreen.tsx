import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { allowsPurpose } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import { Badge, Card, EmptyState, Row, Score, Screen, SectionTitle, T, type Tone } from '../components/ui';
import { ageOn, displayName, todayIst } from '../lib/format';
import { athleteAnalytics, athleteDetail } from '../offline/repos';
import { performanceView, STATUS_TONE } from '../lib/performance';
import { fmtDate } from '../lib/format';
import { space } from '../theme/tokens';

const CONSENT_TONE: Record<string, Tone> = {
  full: 'good',
  core: 'good',
  none: 'watch',
  withdrawn: 'serious',
};

/**
 * An athlete as stored on this phone: identity, squads, consent and attendance. Guardians' and minors'
 * contact details are never synced to devices, so they are not shown here (web profile only).
 */
export function AthleteScreen({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { reference } = useApp();
  const detail = useLive((s) => athleteDetail(s, id), [id]);
  const analytics = useLive((s) => athleteAnalytics(s, id), [id]);
  if (detail === undefined) return <Screen>{null}</Screen>;
  if (detail === null)
    return (
      <Screen>
        <EmptyState>{t('mobile.athlete.notOnPhone')}</EmptyState>
      </Screen>
    );
  const a = detail.athlete;
  const status = a.consentStatus ?? 'none';
  const monitored = allowsPurpose(a.consentPurposes);
  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        <T size="xl" weight="700" role="header">
          {displayName(a, lang)}
        </T>
        <T tone="muted">
          {[
            a.humanId,
            t('mobile.athletes.age', { age: ageOn(a.dateOfBirth, todayIst()) }),
            t(`sex.${a.sex}`),
          ].join(' · ')}
        </T>
        {detail.institutionName ? <T tone="muted">{detail.institutionName}</T> : null}
      </View>

      <Card>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: space.sm,
          }}
        >
          <T weight="600">{t('mobile.consent.title')}</T>
          <Badge label={t(`mobile.consent.${status}`)} tone={CONSENT_TONE[status] ?? 'none'} />
        </View>
        <T size="sm" tone="muted">
          {monitored ? t('mobile.consent.canRecord') : t('mobile.consent.cannotRecord')}
        </T>
      </Card>

      <PerformanceCard
        view={analytics ? performanceView(analytics.progress, analytics.scores, reference) : null}
        lang={lang}
      />

      <View style={{ gap: space.sm }}>
        <SectionTitle>{t('mobile.athlete.squads')}</SectionTitle>
        <Card style={{ padding: 0, gap: 0 }}>
          {detail.squads.length ? (
            detail.squads.map((q) => (
              <View key={q.id} style={{ paddingHorizontal: space.md }}>
                <Row title={q.name} subtitle={q.institutionName} />
              </View>
            ))
          ) : (
            <View style={{ padding: space.md }}>
              <T tone="muted">{t('mobile.athlete.noSquad')}</T>
            </View>
          )}
        </Card>
      </View>

      <Card>
        <T weight="600">{t('mobile.athlete.attendance')}</T>
        <Score size="xl">
          {detail.attendance.marked ? `${detail.attendance.present}/${detail.attendance.marked}` : '—'}
        </Score>
        <T size="sm" tone="muted">
          {t('mobile.athlete.attendanceHint')}
        </T>
      </Card>
    </Screen>
  );
}

/** Status and the four metrics, as the server computed them (synced; never recomputed on the phone). */
function PerformanceCard({ view, lang }: { view: ReturnType<typeof performanceView> | null; lang: Lang }) {
  const { t } = useTranslation();
  const empty = !view || (!view.status && view.metrics.every((m) => m.score === null));
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle>{t('mobile.athlete.performance')}</SectionTitle>
      <Card>
        {empty || !view ? (
          <T tone="muted">{t('mobile.athlete.noAnalytics')}</T>
        ) : (
          <>
            {view.status ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: space.sm,
                }}
              >
                <T size="sm" tone="muted">
                  {t('mobile.athlete.statusAsOf', { date: fmtDate(view.status.cycleEnd) })}
                </T>
                <Badge label={t(`status.${view.status.status}`)} tone={STATUS_TONE[view.status.status]} />
              </View>
            ) : null}
            {view.metrics.map((m) => (
              <Row
                key={m.code}
                title={lang === 'hi' ? m.nameHi : m.nameEn}
                subtitle={
                  m.band
                    ? lang === 'hi'
                      ? m.band.hi
                      : m.band.en
                    : m.score === null
                      ? t('mobile.athlete.noScore')
                      : undefined
                }
                right={<Score size="lg">{m.score === null ? '—' : String(Math.round(m.score))}</Score>}
              />
            ))}
          </>
        )}
      </Card>
    </View>
  );
}
