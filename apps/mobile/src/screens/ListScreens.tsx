import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ScanQrCode, SearchX, Timer, UsersRound } from 'lucide-react-native';
import { allowsPurpose, searchText } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { useApp, useLive } from '../state/AppContext';
import {
  Badge,
  Button,
  CONTENT_MAX,
  EmptyState,
  Row,
  Screen,
  SearchField,
  SkeletonRows,
  T,
  useGutter,
} from '../components/ui';
import { ageOn, displayName, todayIst } from '../lib/format';
import { athletes } from '../offline/repos';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';

/** Initials in a soft square: who the row is about, readable before the name is. */
function Initials({ name }: { name: string }) {
  const { c } = useTheme();
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 40,
        height: 40,
        borderRadius: radius.card,
        backgroundColor: c.actionSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <T size="sm" weight="700" tone="action">
        {letters}
      </T>
    </View>
  );
}

/** Hairline between virtualised rows (the list is one surface, the "lane"). */
function Divider() {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginLeft: 72 }} />;
}

/** Athletes on this phone, searchable by name in either script or by permanent ID. */
export function AthletesScreen({ onOpen, onScan }: { onOpen: (id: string) => void; onScan: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { c } = useTheme();
  const gutter = useGutter();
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
    <Screen
      scroll={false}
      padded={false}
      footer={
        <Button variant="secondary" icon={ScanQrCode} label={t('mobile.scan.title')} onPress={onScan} />
      }
    >
      <View
        style={{ paddingHorizontal: gutter, paddingTop: space.lg, paddingBottom: space.md, gap: space.sm }}
      >
        <SearchField value={q} onChangeText={setQ} placeholder={t('mobile.athletes.search')} />
        {list?.length ? (
          <T size="sm" tone="muted">
            {`${shown.length} / ${list.length}`}
          </T>
        ) : null}
      </View>
      {list === undefined ? (
        <View style={{ paddingHorizontal: gutter }}>
          <SkeletonRows count={6} />
        </View>
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(a) => a.id}
          initialNumToRender={14}
          windowSize={7}
          ItemSeparatorComponent={Divider}
          style={{
            backgroundColor: c.surface,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: c.line,
          }}
          contentContainerStyle={{
            paddingBottom: space.xl,
            width: '100%',
            maxWidth: CONTENT_MAX,
            alignSelf: 'center',
          }}
          renderItem={({ item: a }) => {
            const name = displayName(a, lang);
            return (
              <Row
                title={
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                    <Initials name={a.nameEn} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T weight="600">{name}</T>
                      <T size="sm" tone="muted">
                        {`${a.humanId} · ${t('mobile.athletes.age', { age: ageOn(a.dateOfBirth, today) })} · ${t(`sex.${a.sex}`)}`}
                      </T>
                    </View>
                  </View>
                }
                accessibilityLabel={name}
                divider={false}
                onPress={() => onOpen(a.id)}
                right={
                  allowsPurpose(a.consentPurposes) ? undefined : (
                    <Badge label={t('mobile.consent.none')} tone="watch" />
                  )
                }
              />
            );
          }}
          ListEmptyComponent={
            <EmptyState icon={q ? SearchX : UsersRound}>
              {q ? t('mobile.athletes.noMatch', { q }) : t('mobile.athletes.empty')}
            </EmptyState>
          }
        />
      )}
    </Screen>
  );
}

/** The test library from the reference pack, and the way into an offline test day (FR-ASM-02). */
export function TestsScreen({ onTestDay }: { onTestDay: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { c } = useTheme();
  const { reference } = useApp();
  const tests = reference?.tests ?? [];
  return (
    <Screen
      scroll={false}
      padded={false}
      footer={
        tests.length ? (
          <Button icon={Timer} label={t('mobile.testDay.start')} onPress={onTestDay} />
        ) : undefined
      }
    >
      <FlatList
        data={tests}
        keyExtractor={(x) => x.id}
        ItemSeparatorComponent={() => (
          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginLeft: 68 }} />
        )}
        style={{ backgroundColor: c.surface }}
        contentContainerStyle={{ width: '100%', maxWidth: CONTENT_MAX, alignSelf: 'center' }}
        renderItem={({ item: x }) => (
          <Row
            icon={Timer}
            divider={false}
            title={lang === 'hi' ? x.nameHi : x.nameEn}
            subtitle={`${x.unit} · ${t('mobile.tests.attempts', { count: x.attempts })}`}
            right={
              <Badge
                tone="none"
                icon={false}
                label={
                  x.direction === 'lower' ? t('mobile.tests.lowerIsBetter') : t('mobile.tests.higherIsBetter')
                }
              />
            }
          />
        )}
        ListEmptyComponent={<EmptyState icon={Timer}>{t('mobile.tests.empty')}</EmptyState>}
      />
    </Screen>
  );
}
