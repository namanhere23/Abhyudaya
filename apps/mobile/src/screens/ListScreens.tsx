import { useMemo, useState } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { allowsPurpose, searchText } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import { Badge, Button, EmptyState, Row, Screen, T } from '../components/ui';
import { ageOn, displayName, todayIst } from '../lib/format';
import { athletes } from '../offline/repos';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space, TOUCH, type } from '../theme/tokens';

/** Athletes on this phone, searchable by name in either script or by permanent ID. */
export function AthletesScreen({ onOpen, onScan }: { onOpen: (id: string) => void; onScan: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { c } = useTheme();
  const list = useLive((s) => athletes(s), []);
  const [q, setQ] = useState('');
  const today = todayIst();
  const shown = useMemo(() => {
    const needle = searchText(q.trim());
    if (!needle) return list ?? [];
    return (list ?? []).filter(
      (a) =>
        a.humanId.toLowerCase().startsWith(q.trim().toLowerCase()) ||
        searchText(`${a.nameEn} ${a.nameHi ?? ''}`).includes(needle),
    );
  }, [list, q]);
  return (
    <Screen scroll={false} padded={false}>
      <View style={{ padding: space.lg, paddingBottom: space.sm, gap: space.sm }}>
        <Button variant="secondary" label={t('mobile.scan.title')} onPress={onScan} />
        <TextInput
          accessibilityLabel={t('mobile.athletes.search')}
          placeholder={t('mobile.athletes.search')}
          placeholderTextColor={c.inkSubtle}
          value={q}
          onChangeText={setQ}
          style={{
            minHeight: TOUCH,
            borderWidth: 1,
            borderColor: c.lineStrong,
            borderRadius: radius.input,
            paddingHorizontal: space.md,
            fontSize: type.md,
            color: c.ink,
            backgroundColor: c.surface,
          }}
        />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl }}
        renderItem={({ item: a }) => (
          <Row
            title={displayName(a, lang)}
            subtitle={`${a.humanId} · ${t('mobile.athletes.age', { age: ageOn(a.dateOfBirth, today) })} · ${t(`sex.${a.sex}`)}`}
            onPress={() => onOpen(a.id)}
            right={allowsPurpose(a.consentPurposes) ? undefined : <Badge label={t('mobile.consent.none')} tone="watch" />}
          />
        )}
        ListEmptyComponent={
          <EmptyState>{q ? t('mobile.athletes.noMatch', { q }) : t('mobile.athletes.empty')}</EmptyState>
        }
      />
    </Screen>
  );
}

/** The test library from the reference pack, and the way into an offline test day (FR-ASM-02). */
export function TestsScreen({ onTestDay }: { onTestDay: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { reference } = useApp();
  const tests = reference?.tests ?? [];
  return (
    <Screen scroll={false} padded={false}>
      <FlatList
        data={tests}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ padding: space.lg }}
        ListHeaderComponent={tests.length ? <Button label={t('mobile.testDay.start')} onPress={onTestDay} /> : undefined}
        renderItem={({ item: x }) => (
          <Row
            title={lang === 'hi' ? x.nameHi : x.nameEn}
            subtitle={`${x.unit} · ${t('mobile.tests.attempts', { count: x.attempts })}`}
            right={
              <Badge
                tone="none"
                label={x.direction === 'lower' ? t('mobile.tests.lowerIsBetter') : t('mobile.tests.higherIsBetter')}
              />
            }
          />
        )}
        ListEmptyComponent={<EmptyState>{t('mobile.tests.empty')}</EmptyState>}
      />
    </Screen>
  );
}

/** Alerts arrive with the alerts module (phase 13); until then, an honest empty state. */
export function AlertsScreen() {
  const { t } = useTranslation();
  return (
    <Screen>
      <EmptyState>{t('mobile.alerts.empty')}</EmptyState>
      <T size="sm" tone="subtle" style={{ textAlign: 'center' }}>
        {t('mobile.more.comingSoon')}
      </T>
    </Screen>
  );
}
