import { Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Constants from 'expo-constants';
import type { Lang } from '@khel/i18n';
import { useApp } from '../state/AppContext';
import {
  Award,
  ChartColumn,
  CircleUserRound,
  FileBarChart,
  GraduationCap,
  LogOut,
  RefreshCw,
  Sparkles,
  Trophy,
  Video,
  type LucideIcon,
} from 'lucide-react-native';
import { Badge, Button, Chip, Row, Screen, Section, SwitchRow, T } from '../components/ui';
import { BrandMark } from '../components/brand';
import { useTheme } from '../theme/ThemeProvider';
import { radius } from '../theme/tokens';
import { space } from '../theme/tokens';

/** Role-aware modules (PRD §13.4 "More"): shown only when the role holds the capability. */
const MODULES: { key: string; nav: string; anyOf: string[]; icon: LucideIcon }[] = [
  { key: 'dashboard', nav: 'nav.dashboard', anyOf: ['dashboards.view'], icon: ChartColumn },
  { key: 'competitions', nav: 'nav.competitions', anyOf: ['competitions.manage'], icon: Trophy },
  { key: 'talent', nav: 'nav.talent', anyOf: ['talent.review', 'talent.nominate'], icon: Sparkles },
  { key: 'coach-review', nav: 'nav.coaching', anyOf: ['coach_dev.manage'], icon: GraduationCap },
  { key: 'gamification', nav: 'nav.gamification', anyOf: ['gamification.view'], icon: Award },
  { key: 'reports', nav: 'nav.reports', anyOf: ['reports.generate', 'dashboards.view'], icon: FileBarChart },
  { key: 'portal', nav: 'nav.portal', anyOf: ['portal.view'], icon: CircleUserRound },
  { key: 'my-development', nav: 'nav.myDevelopment', anyOf: ['coach_dev.self'], icon: GraduationCap },
  { key: 'video', nav: 'nav.video', anyOf: ['video.capture'], icon: Video },
];

/** Modules that have a phone screen; the rest are on the web console for now. */
const ON_PHONE = new Set([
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
  const { c } = useTheme();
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

  const problems = (status?.counts.rejected ?? 0) + (status?.counts.conflict ?? 0);
  const name = (prefs.language === 'hi' && session?.nameHi) || session?.name || '';
  // Phone modules first; the ones that live on the web console are listed after, without a chevron.
  const ordered = [
    ...modules.filter((m) => ON_PHONE.has(m.key)),
    ...modules.filter((m) => !ON_PHONE.has(m.key)),
  ];

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View
          style={{
            width: 56,
            height: 56,
            borderRadius: radius.card + 4,
            backgroundColor: c.rail,
            borderWidth: 1,
            borderColor: c.line,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <BrandMark size={34} color="#ffffff" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="heading">{name}</T>
          <T tone="muted">{session ? t(`roles.${session.role}`) : ''}</T>
        </View>
      </View>

      <Section>
        <Row
          icon={RefreshCw}
          title={t('mobile.sync.title')}
          subtitle={
            status?.counts.pending ? t('mobile.sync.waiting', { count: status.counts.pending }) : undefined
          }
          right={problems > 0 ? <Badge tone="critical" label={String(problems)} /> : undefined}
          onPress={onOpenSync}
        />
        <View style={{ paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm }}>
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
        <View style={{ paddingHorizontal: space.lg }}>
          <SwitchRow
            label={t('mobile.more.outdoor')}
            hint={t('mobile.more.outdoorHint')}
            value={prefs.outdoor}
            onChange={(v) => void setPrefs({ outdoor: v })}
          />
        </View>
      </Section>

      {ordered.length ? (
        <Section title={t('mobile.more.modules')}>
          {ordered.map((m) => (
            <Row
              key={m.key}
              icon={m.icon}
              iconTone={ON_PHONE.has(m.key) ? undefined : c.inkSubtle}
              title={t(m.nav)}
              subtitle={ON_PHONE.has(m.key) ? undefined : t('mobile.more.comingSoon')}
              onPress={ON_PHONE.has(m.key) && onOpenModule ? () => onOpenModule(m.key) : undefined}
            />
          ))}
        </Section>
      ) : null}

      <Button variant="secondary" icon={LogOut} label={t('common.signOut')} onPress={confirmSignOut} />
      <T size="sm" tone="subtle" center>
        {`${t('app.name')} · ${t('mobile.more.version', { version: Constants.expoConfig?.version ?? '' })}`}
      </T>
    </Screen>
  );
}
