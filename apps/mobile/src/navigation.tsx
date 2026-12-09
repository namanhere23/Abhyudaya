import { ActivityIndicator, View } from 'react-native';
import { Bell, LayoutGrid, Sunrise, Timer, UsersRound, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { DarkTheme, DefaultTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator, type NativeStackScreenProps } from '@react-navigation/native-stack';
import { useApp } from './state/AppContext';
import { SyncBanner } from './components/sync';
import { CalendarDate } from './components/CalendarDate';
import { AthletesScreen, TestsScreen } from './screens/ListScreens';
import { AlertsScreen } from './screens/AlertsScreen';
import { MoreScreen } from './screens/MoreScreen';
import { CreatePinScreen, UnlockScreen } from './screens/PinScreen';
import { RecordSessionScreen } from './screens/RecordSessionScreen';
import { AthleteScreen } from './screens/AthleteScreen';
import { ScanScreen } from './screens/ScanScreen';
import { SignInScreen } from './screens/SignInScreen';
import { SyncScreen } from './screens/SyncScreen';
import { TestDayScreen } from './screens/TestDayScreen';
import { TodayScreen } from './screens/TodayScreen';
import { CompetitionEntryScreen } from './screens/CompetitionEntryScreen';
import { TalentScreen } from './screens/TalentScreen';
import { CoachReviewScreen } from './screens/CoachReviewScreen';
import { AchievementsScreen } from './screens/gamification/AchievementsScreen';
import { SummaryScreen, type SummaryTarget } from './screens/dashboards/SummaryScreen';
import { VideoCaptureScreen } from './screens/video/VideoCaptureScreen';
import { PortalScreen } from './screens/portal/PortalScreen';
import { WearableConnectionScreen } from './screens/WearableConnectionScreen';
import { useTheme } from './theme/ThemeProvider';
import { TOUCH, type } from './theme/tokens';
import { fontFor } from './theme/typography';
import { useScript } from './components/ui';
import { haptic } from './lib/haptics';

/**
 * App navigation (PRD §13.4): tabs Today · Alerts · Athletes · Tests · More, each a stack. New screens are
 * registered here (append-only, AGENTS.md parallel-work rule).
 */
export type RootStack = {
  Tabs: undefined;
  /** Edit `sessionId`, or start a new session (optionally for a timetabled slot of `squadId`). */
  RecordSession: { sessionId?: string; squadId?: string; minutes?: number };
  Sync: undefined;
  Wearables: { athleteId: string };
  Athlete: { id: string };
  Scan: undefined;
  TestDay: undefined;
  CompetitionEntry: undefined;
  Talent: undefined;
  CoachReview: undefined;
  Achievements: undefined;
  Dashboard: SummaryTarget | undefined;
  VideoCapture: { athleteId?: string } | undefined;
  Portal: undefined;
};

const Stack = createNativeStackNavigator<RootStack>();
const Tab = createBottomTabNavigator();

/** Tab icons (Lucide, as on the web). Today is a sunrise: the day, and the product's name. */
const TAB_ICON: Record<string, LucideIcon> = {
  Today: Sunrise,
  Alerts: Bell,
  Athletes: UsersRound,
  Tests: Timer,
  More: LayoutGrid,
};

/** Icon with the saffron "sun" marker above it on the current tab (the web's bottom-nav marker). */
function TabIcon({ name, color, focused }: { name: string; color: string; focused: boolean }) {
  const { c } = useTheme();
  const I = TAB_ICON[name]!;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{ alignItems: 'center' }}
    >
      <View
        style={{
          position: 'absolute',
          top: -9,
          width: 22,
          height: 3,
          borderBottomLeftRadius: 3,
          borderBottomRightRadius: 3,
          backgroundColor: focused ? c.brandSaffron : 'transparent',
        }}
      />
      <I size={23} color={color} strokeWidth={focused ? 2.25 : 1.75} />
    </View>
  );
}

function Tabs({ navigation }: NativeStackScreenProps<RootStack, 'Tabs'>) {
  const { t } = useTranslation();
  const { c } = useTheme();
  const script = useScript();
  const banner = () => <SyncBanner onOpen={() => navigation.navigate('Sync')} />;
  return (
    <Tab.Navigator
      screenListeners={{ tabPress: () => haptic.select() }}
      screenOptions={({ route }) => ({
        headerStyle: { backgroundColor: c.page },
        headerShadowVisible: false,
        headerTintColor: c.ink,
        headerTitleStyle: { ...fontFor(script, '700'), fontSize: type.lg },
        headerTitleAllowFontScaling: false,
        headerRight: () => <CalendarDate />,
        tabBarActiveTintColor: c.action,
        tabBarInactiveTintColor: c.inkMuted,
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopColor: c.line,
          minHeight: TOUCH + 16,
          paddingTop: 6,
        },
        tabBarLabelStyle: { ...fontFor(script, '600'), fontSize: type.xs, marginTop: 2 },
        tabBarAllowFontScaling: true,
        tabBarLabelPosition: 'below-icon',
        tabBarIcon: ({ color, focused }) => <TabIcon name={route.name} color={color} focused={focused} />,
      })}
      screenLayout={({ children }) => (
        <View style={{ flex: 1 }}>
          {banner()}
          {children}
        </View>
      )}
    >
      <Tab.Screen name="Today" options={{ title: t('nav.today'), headerShown: false }}>
        {() => <TodayScreen onRecord={(params) => navigation.navigate('RecordSession', params)} />}
      </Tab.Screen>
      <Tab.Screen name="Alerts" component={AlertsScreen} options={{ title: t('nav.alerts') }} />
      <Tab.Screen name="Athletes" options={{ title: t('nav.athletes') }}>
        {() => (
          <AthletesScreen
            onOpen={(id) => navigation.navigate('Athlete', { id })}
            onScan={() => navigation.navigate('Scan')}
          />
        )}
      </Tab.Screen>
      <Tab.Screen name="Tests" options={{ title: t('nav.tests') }}>
        {() => <TestsScreen onTestDay={() => navigation.navigate('TestDay')} />}
      </Tab.Screen>
      <Tab.Screen name="More" options={{ title: t('nav.more') }}>
        {() => (
          <MoreScreen
            onOpenSync={() => navigation.navigate('Sync')}
            onOpenModule={(key) => {
              if (key === 'competitions') navigation.navigate('CompetitionEntry');
              if (key === 'talent') navigation.navigate('Talent');
              if (key === 'my-development') navigation.navigate('CoachReview');
              if (key === 'gamification') navigation.navigate('Achievements');
              if (key === 'dashboard') navigation.navigate('Dashboard');
              if (key === 'video') navigation.navigate('VideoCapture');
              if (key === 'portal') navigation.navigate('Portal');
            }}
          />
        )}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

export function RootNavigation() {
  const { t } = useTranslation();
  const { phase } = useApp();
  const { c, scheme } = useTheme();
  const script = useScript();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme: Theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: c.action,
      background: c.page,
      card: c.surface,
      text: c.ink,
      border: c.line,
    },
    fonts: {
      regular: { fontFamily: fontFor(script, '400').fontFamily!, fontWeight: '400' },
      medium: { fontFamily: fontFor(script, '600').fontFamily!, fontWeight: '600' },
      bold: { fontFamily: fontFor(script, '700').fontFamily!, fontWeight: '700' },
      heavy: { fontFamily: fontFor(script, '800').fontFamily!, fontWeight: '800' },
    },
  };

  if (phase === 'loading')
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.page }}>
        <ActivityIndicator color={c.action} accessibilityLabel={t('common.loading')} />
      </View>
    );

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: c.page },
          headerShadowVisible: false,
          headerTintColor: c.action,
          headerTitleStyle: { ...fontFor(script, '700'), fontSize: type.lg, color: c.ink },
          headerBackButtonDisplayMode: 'minimal',
          headerRight: () => <CalendarDate />,
          contentStyle: { backgroundColor: c.page },
          animation: 'slide_from_right',
        }}
      >
        {phase === 'signedOut' ? (
          <Stack.Screen name="Tabs" component={SignInScreen} options={{ headerShown: false }} />
        ) : phase === 'needsPin' ? (
          <Stack.Screen name="Tabs" component={CreatePinScreen} options={{ headerShown: false }} />
        ) : phase === 'locked' ? (
          <Stack.Screen name="Tabs" component={UnlockScreen} options={{ headerShown: false }} />
        ) : (
          <>
            <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
            <Stack.Screen name="RecordSession" options={{ title: t('mobile.session.title') }}>
              {({ route, navigation }) => (
                <RecordSessionScreen
                  sessionId={route.params.sessionId}
                  squadId={route.params.squadId}
                  minutes={route.params.minutes}
                  onDone={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="Sync" component={SyncScreen} options={{ title: t('mobile.sync.title') }} />
            <Stack.Screen name="Athlete" options={{ title: t('mobile.athlete.title') }}>
              {({ route, navigation }) => (
                <AthleteScreen id={route.params.id} onTracker={() => navigation.navigate('Wearables', { athleteId: route.params.id })} />
              )}
            </Stack.Screen>
            <Stack.Screen name="Scan" options={{ title: t('mobile.scan.title') }}>
              {({ navigation }) => <ScanScreen onFound={(id) => navigation.replace('Athlete', { id })} />}
            </Stack.Screen>
            <Stack.Screen
              name="TestDay"
              component={TestDayScreen}
              options={{ title: t('mobile.testDay.title') }}
            />
            <Stack.Screen
              name="CompetitionEntry"
              component={CompetitionEntryScreen}
              options={{ title: t('mobile.competition.competitions') }}
            />
            <Stack.Screen
              name="Talent"
              component={TalentScreen}
              options={{ title: t('talent.mobile.title') }}
            />
            <Stack.Screen
              name="CoachReview"
              component={CoachReviewScreen}
              options={{ title: t('coaching.mobile.title') }}
            />
            <Stack.Screen
              name="Achievements"
              component={AchievementsScreen}
              options={{ title: t('gamification.mobile.title') }}
            />
            <Stack.Screen name="Dashboard" options={{ title: t('dash.title') }}>
              {({ route, navigation }) => (
                <SummaryScreen
                  target={route.params ?? {}}
                  onOpenNode={(next) => navigation.push('Dashboard', next)}
                  onOpenAthlete={(id) => navigation.navigate('Athlete', { id })}
                />
              )}
            </Stack.Screen>
            <Stack.Screen name="VideoCapture" options={{ title: t('mobileVideo.title') }}>
              {({ route }) => <VideoCaptureScreen athleteId={route.params?.athleteId} />}
            </Stack.Screen>
            <Stack.Screen name="Wearables" options={{ title: t('wearable.title') }}>
              {({ route }) => <WearableConnectionScreen key={route.params.athleteId} athleteId={route.params.athleteId} />}
            </Stack.Screen>
            <Stack.Screen name="Portal" options={{ title: t('mobilePortal.title') }}>
              {({ navigation }) => <PortalScreen onTracker={(athleteId) => navigation.navigate('Wearables', { athleteId })} />}
            </Stack.Screen>
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
