import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChartColumn, RotateCw } from 'lucide-react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NodeLevel } from '@khel/api-client';
import { istToday, periodOf, previousPeriod } from '@khel/core';
import { periodLabel, type Lang } from '@khel/i18n';
import { useApp } from '../../state/AppContext';
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  Row,
  Score,
  Screen,
  SectionTitle,
  T,
  Section,
  ErrorState,
  Skeleton,
} from '../../components/ui';
import { childLines, kpiLines, loadSummary, type SummaryResult } from '../../lib/dashboards';
import { fmtDate, fmtTime } from '../../lib/format';
import { space, radius } from '../../theme/tokens';
import { AttendanceTrend } from './AttendanceTrend';

export interface SummaryTarget {
  level?: NodeLevel;
  id?: string;
  period?: string;
}

/**
 * The role dashboard on the phone (P17): KPI tiles against the previous period and the units one level
 * down, worst first, to drill into. The same summary endpoint as the web; cached for offline reading.
 */
export function SummaryScreen({
  target,
  onOpenNode,
  onOpenAthlete,
}: {
  target: SummaryTarget;
  onOpenNode: (t: SummaryTarget) => void;
  onOpenAthlete: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language === 'hi' ? 'hi' : 'en') as Lang;
  const { client, store } = useApp();
  const [data, setData] = useState<SummaryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { level, id, period } = target;
  const refresh = useCallback(async () => {
    if (!store) return;
    setLoading(true);
    setError(null);
    try {
      setData(await loadSummary((q) => client.dashboards.summary(q), store, { level, id, period }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [client, store, level, id, period]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const periods = useMemo(() => {
    const today = istToday();
    const m = periodOf('month', today);
    const q = periodOf('quarter', today);
    return [m, previousPeriod(m), q, previousPeriod(q)];
  }, []);
  const s = data?.summary ?? null;
  const place = s ? (lang === 'hi' && s.node.nameHi ? s.node.nameHi : s.node.name) : '';

  return (
    <Screen>
      <View style={{ gap: space.md }}>
        {data?.offline && (
          <T size="sm" tone="subtle">
            {data.fetchedAt
              ? t('dash.mobile.offline', {
                  time: `${fmtDate(data.fetchedAt)} ${fmtTime(data.fetchedAt, lang)}`,
                })
              : t('dash.mobile.offlineNever')}
          </T>
        )}
        {error && <ErrorState error={new Error(error)} onRetry={() => void refresh()} />}
        {!data && loading ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height={116} rounded={radius.card} style={{ flexGrow: 1, flexBasis: 150 }} />
            ))}
          </View>
        ) : null}
        {s && (
          <>
            <T weight="700" size="lg">
              {place}
            </T>
            <AttendanceTrend trends={s.trends} lang={lang} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {s.path.slice(0, -1).map((n) => (
                <Chip
                  key={`${n.level}:${n.id ?? ''}`}
                  selected={false}
                  label={lang === 'hi' && n.nameHi ? n.nameHi : n.name}
                  onPress={() => onOpenNode({ level: n.level, id: n.id ?? undefined, period: s.period.key })}
                />
              ))}
            </View>
            <SectionTitle>{t('dash.period')}</SectionTitle>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {periods.map((p) => (
                <Chip
                  key={p.key}
                  selected={p.key === s.period.key}
                  label={periodLabel(lang, p.key)}
                  onPress={() =>
                    onOpenNode({ level: s.node.level, id: s.node.id ?? undefined, period: p.key })
                  }
                />
              ))}
            </View>
            <T size="sm" tone="muted">
              {s.dataAsOf ? t('dash.dataAsOf', { date: fmtDate(s.dataAsOf) }) : t('dash.notComputed')}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              {kpiLines(s, lang).map((k) => (
                <Card key={k.code} style={{ flexGrow: 1, flexBasis: 150 }}>
                  <View style={{ gap: space.xs }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                      <T size="sm" tone="muted">
                        {k.name}
                      </T>
                      {k.trend && k.change && (
                        <Badge
                          label={`${k.change} · ${t(`dash.trend.${k.trend}`)}`}
                          tone={k.trend === 'better' ? 'good' : k.trend === 'worse' ? 'watch' : 'none'}
                        />
                      )}
                    </View>
                    <Score size="xl">{k.value}</Score>
                    <T size="sm" tone="muted">
                      {k.previous === null ? t('dash.noPrevious') : t('dash.previous', { value: k.previous })}
                    </T>
                  </View>
                </Card>
              ))}
            </View>
            {s.children.length > 0 && (
              <Section title={t(`dash.children.${s.childLevel}`)}>
                {childLines(s, lang).map((c) => (
                  <Row
                    key={c.id}
                    title={c.name}
                    subtitle={`${t('dash.mobile.stalledShort', { value: c.stalled })} · ${t('dash.mobile.coverageShort', { value: c.coverage })}`}
                    right={<Score size="md">{c.athletes}</Score>}
                    accessibilityLabel={t('dash.open', { name: c.name })}
                    onPress={() =>
                      c.target.kind === 'athlete'
                        ? onOpenAthlete(c.target.id)
                        : onOpenNode({ level: c.target.level, id: c.target.id, period: s.period.key })
                    }
                  />
                ))}
              </Section>
            )}
            <T size="sm" tone="muted">
              {t('dash.mobile.web')}
            </T>
          </>
        )}
        {data && !s && <EmptyState icon={ChartColumn}>{t('dash.noData')}</EmptyState>}
        <Button
          variant="ghost"
          compact
          icon={RotateCw}
          style={{ alignSelf: 'center' }}
          label={t('dash.mobile.refresh')}
          loading={loading}
          onPress={() => void refresh()}
        />
      </View>
    </Screen>
  );
}
