import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { allowsPurpose } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import { Badge, Button, Card, EmptyState, Row, Score, Screen, SectionTitle, T, type Tone } from '../components/ui';
import { SummaryCard } from './narratives/SummaryCard';
import { ageOn, displayName, todayIst } from '../lib/format';
import { athleteAnalytics, athleteDetail } from '../offline/repos';
import {
  goalsView,
  metricHistory,
  performanceView,
  STATUS_TONE,
  type GoalView,
  type LocalMetricScore,
} from '../lib/performance';
import { useTheme } from '../theme/ThemeProvider';
import { radius } from '../theme/tokens';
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
export function AthleteScreen({ id, onTracker }: { id: string; onTracker?: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { reference, session } = useApp();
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

      {onTracker && session?.capabilities['wearables.view'] && (
        <Button label={t('wearable.tab')} onPress={onTracker} />
      )}
      <PerformanceCard
        view={analytics ? performanceView(analytics.progress, analytics.scores, reference) : null}
        scores={analytics?.scores ?? []}
        lang={lang}
      />

      {analytics ? (
        <GoalsCard
          goals={goalsView(analytics.goals, analytics.results, analytics.scores, reference, todayIst())}
          lang={lang}
        />
      ) : null}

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

      <SummaryCard athleteId={id} />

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

/**
 * Status and the four metrics as a grid, as the server computed them (synced; never recomputed on the
 * phone). Tapping a metric shows its score per assessment cycle.
 */
function PerformanceCard({
  view,
  scores,
  lang,
}: {
  view: ReturnType<typeof performanceView> | null;
  scores: readonly LocalMetricScore[];
  lang: Lang;
}) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const empty = !view || (!view.status && view.metrics.every((m) => m.score === null));
  const shown = view?.metrics.find((m) => m.code === open);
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
            <T size="xs" tone="muted">
              {t('mobile.athlete.tapForHistory')}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {view.metrics.map((m) => {
                const name = lang === 'hi' ? m.nameHi : m.nameEn;
                const selected = open === m.code;
                return (
                  <Pressable
                    key={m.code}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: selected }}
                    accessibilityLabel={`${name}: ${m.score === null ? t('mobile.athlete.noScore') : Math.round(m.score)}`}
                    onPress={() => setOpen(selected ? null : m.code)}
                    style={{
                      flexBasis: '47%',
                      flexGrow: 1,
                      minHeight: 88,
                      padding: space.md,
                      gap: space.xs,
                      borderRadius: radius.card,
                      borderWidth: selected ? 2 : 1,
                      borderColor: selected ? c.action : c.line,
                      backgroundColor: c.surface,
                    }}
                  >
                    <T size="sm" weight="600">
                      {name}
                    </T>
                    <Score size="xl">{m.score === null ? '—' : String(Math.round(m.score))}</Score>
                    <T size="xs" tone="muted">
                      {m.band
                        ? lang === 'hi'
                          ? m.band.hi
                          : m.band.en
                        : m.score === null
                          ? t('mobile.athlete.noScore')
                          : ''}
                    </T>
                  </Pressable>
                );
              })}
            </View>
            {shown ? (
              <View style={{ gap: space.xs }} accessibilityLiveRegion="polite">
                <T weight="600">{`${lang === 'hi' ? shown.nameHi : shown.nameEn} · ${t('mobile.athlete.metricHistory')}`}</T>
                {metricHistory(scores, shown.code).map((h) => (
                  <Row
                    key={h.asOf}
                    title={fmtDate(h.asOf)}
                    right={<Score size="md">{h.score === null ? '—' : String(Math.round(h.score))}</Score>}
                  />
                ))}
              </View>
            ) : null}
          </>
        )}
      </Card>
    </View>
  );
}

/** Open goals with progress computed on the phone from synced results (same maths as the server). */
function GoalsCard({ goals, lang }: { goals: GoalView[]; lang: Lang }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <SectionTitle>{t('mobile.athlete.goals')}</SectionTitle>
      <Card>
        {goals.length === 0 ? (
          <T tone="muted">{t('mobile.athlete.noGoals')}</T>
        ) : (
          goals.map((g) => {
            const p = g.progress;
            return (
              <View key={g.id} style={{ gap: space.xs }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                  <T weight="600" style={{ flexShrink: 1 }}>
                    {lang === 'hi' && g.titleHi ? g.titleHi : g.titleEn}
                  </T>
                  <Badge
                    label={t(`profile.goals.status.${g.status}`)}
                    tone={g.status === 'proposed' ? 'action' : 'none'}
                  />
                </View>
                <T size="sm" tone="muted">
                  {t('mobile.athlete.goalBy', { date: fmtDate(g.targetDate) })}
                </T>
                {p.percent !== null ? (
                  <View
                    accessibilityRole="progressbar"
                    accessibilityValue={{ min: 0, max: 100, now: Math.round(p.percent) }}
                    style={{ height: 8, borderRadius: radius.pill, backgroundColor: c.surfaceSunken }}
                  >
                    <View
                      style={{
                        height: 8,
                        width: `${p.percent}%`,
                        borderRadius: radius.pill,
                        backgroundColor: c.action,
                      }}
                    />
                  </View>
                ) : null}
                <T size="sm">
                  {p.achieved
                    ? t('profile.goals.achievedFlag')
                    : p.percent === null
                      ? t('profile.goals.progressUnknown')
                      : `${t('profile.goals.progress', { percent: Math.round(p.percent) })}${
                          p.onSchedule === false ? ` · ${t('profile.goals.behind')}` : ''
                        }`}
                </T>
              </View>
            );
          })
        )}
      </Card>
    </View>
  );
}
