import { StatusBar } from 'expo-status-bar';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from './src/state/AppContext';
import { i18n } from './src/lib/i18n';
import { RootNavigation } from './src/navigation';
import { ThemeProvider, useTheme } from './src/theme/ThemeProvider';

function Themed() {
  const { prefs } = useApp();
  return (
    <ThemeProvider outdoorMode={prefs.outdoor}>
      <Bar />
      <RootNavigation />
    </ThemeProvider>
  );
}

function Bar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <I18nextProvider i18n={i18n}>
        <AppProvider>
          <Themed />
        </AppProvider>
      </I18nextProvider>
    </SafeAreaProvider>
  );
}
