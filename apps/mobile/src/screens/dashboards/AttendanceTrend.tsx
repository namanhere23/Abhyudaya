import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { periodLabel, type Lang } from '@khel/i18n';
import { formatKpi } from '@khel/core';
import type { DashboardSummary } from '@khel/api-client';
import { Card, SectionTitle, T } from '../../components/ui';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

export function AttendanceTrend({ trends, lang }: { trends: DashboardSummary['trends']; lang: Lang }) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const recent = trends.slice(-4);
  if (recent.filter((row) => row.attendanceRate !== null).length < 2) return null;
  return (
    <Card>
      <SectionTitle>{t('dash.trends.attendance')}</SectionTitle>
      {recent.map(({ period, attendanceRate }) => {
        const date = periodLabel(lang, period);
        const value = formatKpi('percent', attendanceRate);
        return (
          <View
            key={period}
            accessible
            accessibilityLabel={date + ', ' + value}
            style={{ gap: space.xs, marginTop: space.sm }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.xs }}>
              <T size="sm">{date}</T>
              <T size="sm" weight="700">
                {value}
              </T>
            </View>
            <View style={{ height: 6, backgroundColor: c.surfaceSunken, borderRadius: 3 }}>
              {attendanceRate !== null && (
                <View
                  style={{
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: c.action,
                    width: `${Math.max(0, Math.min(100, attendanceRate * 100))}%`,
                  }}
                />
              )}
            </View>
          </View>
        );
      })}
    </Card>
  );
}
