import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { BadgeView, GamInsights } from '@khel/api-client';
import type { Lang } from '@khel/i18n';
import { useApp } from '../../state/AppContext';
import { useTheme } from '../../theme/ThemeProvider';
import { Badge, Card, EmptyState, Screen, Score, SectionTitle, T } from '../../components/ui';
import {
  badgeSummary,
  boardPlace,
  loadAchievements,
  recordKey,
  type AchievementsResult,
} from '../../lib/gamification';
import { fmtDate, fmtNumber, fmtTime } from '../../lib/format';
import { radius, space } from '../../theme/tokens';

const pick = (lang: Lang, en: string, hi: string | null) => (lang === 'hi' && hi ? hi : en);

/**
 * The signed-in athlete's or coach's achievements on the phone (P16-T07): level and XP, latest badges and
 * the closest locked ones, streaks, personal records, record distances and their place on a board. Cached
 * for offline reading; the full cabinet and every leaderboard are on the web console.
 */
export function AchievementsScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { client, store } = useApp();
  const [res, setRes] = useState<AchievementsResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!store) return;
    setError(null);
    try {
      const g = client.gamification;
      setRes(
        await loadAchievements(
          {
            me: () => g.me(),
            profile: (type, id) => g.profile(type, id),
            insights: (id) => g.insights(id),
            boards: () => g.boards(),
            board: (code) => g.board(code),
          },
          store,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [client, store]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const data = res?.data;
  const p = data?.profile;
  const s = p ? badgeSummary(p) : null;
  const place = boardPlace(data?.board ?? null);
  return (
    <Screen>
      <View style={{ gap: space.md }}>
        {res?.offline && (
          <T size="sm" tone="subtle">
            {res.fetchedAt
              ? t('gamification.mobile.offline', {
                  time: `${fmtDate(res.fetchedAt)} ${fmtTime(res.fetchedAt, lang)}`,
                })
              : t('gamification.mobile.offlineNever')}
          </T>
        )}
        {error && <T tone="danger">{error}</T>}
        {res?.notSubject && <EmptyState>{t('gamification.mobile.notSubject')}</EmptyState>}
        {p && s && (
          <>
            <Card>
              {p.level && (
                <T weight="600">
                  {t('gamification.level.label', {
                    level: p.level.level,
                    name: pick(lang, p.level.nameEn, p.level.nameHi),
                  })}
                </T>
              )}
              <Score>{`${fmtNumber(p.xp.total, lang)} XP`}</Score>
              {p.level && <Bar share={p.level.progress} label={t('gamification.level.ring')} />}
              <T size="sm" tone="muted">
                {p.level?.nextMinXp != null
                  ? t('gamification.level.next', {
                      xp: fmtNumber(p.level.nextMinXp - p.xp.total, lang),
                      name: pick(lang, p.level.nextNameEn ?? '', p.level.nextNameHi),
                    })
                  : t('gamification.level.top')}
              </T>
              <T size="sm" tone="muted">
                {t('gamification.level.season', {
                  xp: fmtNumber(p.xp.season, lang),
                  from: fmtDate(p.xp.seasonStart),
                })}
              </T>
            </Card>

            <SectionTitle>{t('gamification.badges.earned', { n: s.earned, total: s.total })}</SectionTitle>
            <T weight="600">{t('gamification.mobile.recent')}</T>
            {s.recent.map((b) => (
              <BadgeCard key={b.code} b={b} lang={lang} />
            ))}
            {s.closest.length > 0 && <T weight="600">{t('gamification.mobile.closest')}</T>}
            {s.closest.map((b) => (
              <BadgeCard key={b.code} b={b} lang={lang} />
            ))}

            <SectionTitle>{t('gamification.streaks.title')}</SectionTitle>
            <Card>
              {p.streaks.length === 0 ? (
                <T tone="muted">{t('gamification.streaks.empty')}</T>
              ) : (
                p.streaks.map((x) => (
                  <View key={x.kind} style={{ gap: 2 }}>
                    <T>{t(`gamification.streaks.${x.kind}`, { defaultValue: x.kind })}</T>
                    <T size="sm" tone="muted">
                      {`${t('gamification.streaks.current', { n: x.current })} · ${t('gamification.streaks.best', { n: x.best })}`}
                    </T>
                  </View>
                ))
              )}
            </Card>

            {data?.board && (
              <>
                <SectionTitle>{t('gamification.boards.title')}</SectionTitle>
                <Card>
                  {data.board.hidden ? (
                    <T>
                      {t('gamification.mobile.boardHidden', {
                        board: pick(lang, data.board.definition.nameEn, data.board.definition.nameHi),
                      })}
                    </T>
                  ) : (
                    <>
                      <T weight="600">
                        {t('gamification.mobile.board', {
                          board: pick(lang, data.board.definition.nameEn, data.board.definition.nameHi),
                        })}
                      </T>
                      <T>
                        {place
                          ? t('gamification.boards.yourRank', { rank: place.rank, count: place.count })
                          : t('gamification.boards.notRanked')}
                      </T>
                    </>
                  )}
                  <T size="sm" tone="muted">
                    {t(`gamification.formula.${data.board.definition.measure}`, { defaultValue: '' })}
                  </T>
                </Card>
              </>
            )}

            {p.personalRecords.length > 0 && (
              <>
                <SectionTitle>{t('gamification.prs.title')}</SectionTitle>
                {p.personalRecords.slice(0, 5).map((r) => (
                  <Card key={`${r.testCode}-${r.setOn}-${r.value}`}>
                    <T weight="600">{pick(lang, r.nameEn, r.nameHi)}</T>
                    <T>
                      {t('gamification.prs.beat', {
                        value: fmtNumber(r.value, lang, r.decimals),
                        unit: r.unit,
                        previous: fmtNumber(r.previousValue ?? 0, lang, r.decimals),
                      })}
                    </T>
                    <T size="sm" tone="muted">
                      {fmtDate(r.setOn)}
                    </T>
                  </Card>
                ))}
              </>
            )}

            {data?.insights && data.insights.tests.length > 0 && (
              <InsightsList v={data.insights} lang={lang} />
            )}
            <T size="sm" tone="muted">
              {t('gamification.mobile.moreOnWeb')}
            </T>
          </>
        )}
      </View>
    </Screen>
  );
}

function Bar({ share, label }: { share: number; label: string }) {
  const { c } = useTheme();
  const pct = Math.round(Math.max(0, Math.min(1, share)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={{ height: 6, borderRadius: radius.pill, backgroundColor: c.line, overflow: 'hidden' }}
    >
      <View style={{ width: `${pct}%`, height: '100%', backgroundColor: c.action }} />
    </View>
  );
}

function BadgeCard({ b, lang }: { b: BadgeView; lang: Lang }) {
  const { t } = useTranslation();
  return (
    <Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }}>
        <T weight="600">{pick(lang, b.nameEn, b.nameHi)}</T>
        <Badge label={t(`gamification.tier.${b.tier}`)} tone={b.earned ? 'action' : 'none'} />
        {b.unseen && <Badge label={t('gamification.badges.new')} tone="good" />}
      </View>
      <T size="sm">{pick(lang, b.descriptionEn, b.descriptionHi)}</T>
      {b.earned ? (
        <T size="sm" tone="muted">
          {t('gamification.badges.times', { count: b.times })}
        </T>
      ) : (
        b.progress && (
          <>
            <Bar share={b.progress.current / b.progress.target} label={pick(lang, b.nameEn, b.nameHi)} />
            <T size="sm" tone="muted">
              {t('gamification.badges.progress', {
                current: fmtNumber(b.progress.current, lang, 2),
                target: fmtNumber(b.progress.target, lang, 2),
              })}
            </T>
          </>
        )
      )}
    </Card>
  );
}

function InsightsList({ v, lang }: { v: GamInsights; lang: Lang }) {
  const { t } = useTranslation();
  return (
    <>
      <SectionTitle>{t('gamification.insights.title')}</SectionTitle>
      {v.tests.map((x) => (
        <Card key={x.testCode}>
          <T weight="600">{pick(lang, x.nameEn, x.nameHi)}</T>
          <T>
            {t('gamification.insights.best', {
              value: fmtNumber(x.best.value, lang, x.decimals),
              unit: x.unit,
            })}
          </T>
          {x.records.map((r) => (
            <T key={r.scopeLevel + r.source} size="sm">
              {t(`gamification.insights.${recordKey(r)}`, {
                level: t(`gamification.insights.level.${r.scopeLevel}`, { defaultValue: r.scopeLevel }),
                gap: fmtNumber(r.gap, lang, x.decimals),
                unit: x.unit,
                value: fmtNumber(r.value, lang, x.decimals),
                holder: r.holderName ?? '',
              })}
            </T>
          ))}
          {x.category.percentile !== null && (
            <T size="sm" tone="muted">
              {t('gamification.insights.percentile', {
                pct: fmtNumber(x.category.percentile, lang),
                count: x.category.participants,
              })}
            </T>
          )}
        </Card>
      ))}
    </>
  );
}
