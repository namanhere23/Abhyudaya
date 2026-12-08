import { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { I18nextProvider } from 'react-i18next';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from './src/state/AppContext';
import { i18n } from './src/lib/i18n';
import { RootNavigation } from './src/navigation';
import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';
import { APP_FONTS } from './src/theme/fonts';
import { FirstLaunch, useIntroSeen } from './src/screens/intro/FirstLaunch';

// Keep the native splash (Raat with the mark) up until fonts and the first screen are ready, so every
// launch goes straight from splash to a finished screen with no flash of fallback type.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions?.({ duration: 220, fade: true });

function Themed() {
  const { prefs, phase } = useApp();
  const intro = useIntroSeen();
  const ready = phase !== 'loading' && intro.loaded;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  // Someone already signed in on this phone (an update, not a new install) never gets the intro.
  useEffect(() => {
    if (intro.show && phase !== 'loading' && phase !== 'signedOut') intro.markSeen();
  }, [intro, phase]);
  return (
    <ThemeProvider outdoorMode={prefs.outdoor}>
      <Bar dark={intro.show || phase === 'signedOut' || phase === 'needsPin' || phase === 'locked'} />
      {intro.show && phase === 'signedOut' ? <FirstLaunch onDone={intro.markSeen} /> : <RootNavigation />}
    </ThemeProvider>
  );
}

function Bar({ dark }: { dark: boolean }) {
  const { scheme } = useTheme();
  return <StatusBar style={dark || scheme === 'dark' ? 'light' : 'dark'} />;
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts(APP_FONTS);
  // A font that fails to load must never block the app: system fonts take over.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGaveUp(true), 4000);
    return () => clearTimeout(id);
  }, []);
  if (!fontsLoaded && !fontError && !gaveUp) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nextProvider i18n={i18n}>
          <AppProvider>
            <Themed />
          </AppProvider>
        </I18nextProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
