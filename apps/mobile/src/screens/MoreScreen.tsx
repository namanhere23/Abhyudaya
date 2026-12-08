import { Alert, Platform, TurboModuleRegistry, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Constants from 'expo-constants';
import type { Lang } from '@khel/i18n';
import { useApp } from '../state/AppContext';
import { Badge, Button, Chip, Row, Screen, SectionTitle, SwitchRow, T } from '../components/ui';
import { space } from '../theme/tokens';

/** Role-aware modules (PRD §13.4 "More"): shown only when the role holds the capability. */
const MODULES: { key: string; nav: string; anyOf: string[] }[] = [
  ...(Platform.OS === 'android' && Number(Platform.Version) >= 28 && TurboModuleRegistry.get('HealthConnect')
    ? [{ key: 'wearables', nav: 'wearable.title', anyOf: ['wearables.self'] }]
    : []),
  { key: 'dashboard', nav: 'nav.dashboard', anyOf: ['dashboards.view'] },
  { key: 'competitions', nav: 'nav.competitions', anyOf: ['competitions.manage'] },
  { key: 'talent', nav: 'nav.talent', anyOf: ['talent.review', 'talent.nominate'] },
  { key: 'coach-review', nav: 'nav.coaching', anyOf: ['coach_dev.manage'] },
  { key: 'gamification', nav: 'nav.gamification', anyOf: ['gamification.view'] },
  { key: 'reports', nav: 'nav.reports', anyOf: ['reports.generate', 'dashboards.view'] },
  { key: 'portal', nav: 'nav.portal', anyOf: ['portal.view'] },
  { key: 'my-development', nav: 'nav.myDevelopment', anyOf: ['coach_dev.self'] },
  { key: 'video', nav: 'nav.video', anyOf: ['video.capture'] },
];

/** Modules that have a phone screen; the rest are on the web console for now. */
const ON_PHONE = new Set([
  'wearables',
  'competitions',
  'talent',
  'my-development',
  'gamification',
  'dashboard',
  'video',
  'portal',
]);

export function MoreScreen({
  onOpenSync,
  onOpenModule,
}: {
  onOpenSync: () => void;
  onOpenModule?: (key: string) => void;
}) {
  const { t } = useTranslation();
  const { session, prefs, setPrefs, signOut, status } = useApp();
  const caps = session?.capabilities ?? {};
  const unsent = (status?.counts.pending ?? 0) + (status?.counts.rejected ?? 0);
  const modules = MODULES.filter((m) => m.anyOf.some((c) => caps[c]));

  function confirmSignOut() {
    if (!unsent) return void signOut();
    Alert.alert(t('common.signOut'), t('mobile.more.signOutWarning', { count: unsent }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('mobile.more.signOutAnyway'), style: 'destructive', onPress: () => void signOut() },
    ]);
  }

  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        <T size="lg" weight="700">
          {(prefs.language === 'hi' && session?.nameHi) || session?.name}
        </T>
        <T tone="muted">{session ? t(`roles.${session.role}`) : ''}</T>
      </View>

      <View>
        <Row
          title={t('mobile.sync.title')}
          subtitle={
            status?.counts.pending ? t('mobile.sync.waiting', { count: status.counts.pending }) : undefined
          }
          right={
            (status?.counts.rejected ?? 0) + (status?.counts.conflict ?? 0) > 0 ? (
              <Badge
                tone="critical"
                label={String((status?.counts.rejected ?? 0) + (status?.counts.conflict ?? 0))}
              />
            ) : undefined
          }
          onPress={onOpenSync}
        />
        <View style={{ paddingVertical: space.md, gap: space.sm }}>
          <T weight="600">{t('mobile.more.language')}</T>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: space.sm }}>
            {(['en', 'hi'] as Lang[]).map((l) => (
              <Chip
                key={l}
                label={l === 'en' ? 'English' : 'हिन्दी'}
                selected={prefs.language === l}
                onPress={() => void setPrefs({ language: l })}
              />
            ))}
          </View>
        </View>
        <SwitchRow
          label={t('mobile.more.outdoor')}
          hint={t('mobile.more.outdoorHint')}
          value={prefs.outdoor}
          onChange={(v) => void setPrefs({ outdoor: v })}
        />
      </View>

      {modules.length ? (
        <View>
          <SectionTitle>{t('mobile.more.modules')}</SectionTitle>
          {modules.map((m) => (
            <Row
              key={m.key}
              title={t(m.nav)}
              subtitle={ON_PHONE.has(m.key) ? undefined : t('mobile.more.comingSoon')}
              onPress={ON_PHONE.has(m.key) && onOpenModule ? () => onOpenModule(m.key) : undefined}
            />
          ))}
        </View>
      ) : null}

      <Button variant="secondary" label={t('common.signOut')} onPress={confirmSignOut} />
      <T size="sm" tone="subtle" style={{ textAlign: 'center' }}>
        {t('mobile.more.version', { version: Constants.expoConfig?.version ?? '' })}
      </T>
    </Screen>
  );
}
