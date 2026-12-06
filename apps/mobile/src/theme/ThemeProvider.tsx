import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { dark, light, outdoor, type Palette } from './tokens';

interface ThemeValue {
  c: Palette;
  scheme: 'light' | 'dark' | 'outdoor';
}

const ThemeContext = createContext<ThemeValue>({ c: light, scheme: 'light' });

/** Follows the phone's light/dark setting; outdoor mode (high contrast) overrides it. */
export function ThemeProvider({ outdoorMode, children }: { outdoorMode: boolean; children: ReactNode }) {
  const system = useColorScheme();
  const value = useMemo<ThemeValue>(() => {
    if (outdoorMode) return { c: outdoor, scheme: 'outdoor' };
    return system === 'dark' ? { c: dark, scheme: 'dark' } : { c: light, scheme: 'light' };
  }, [outdoorMode, system]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
