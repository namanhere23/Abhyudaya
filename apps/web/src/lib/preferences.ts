import { useCallback, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'outdoor';
export const THEMES: Theme[] = ['light', 'dark', 'outdoor'];

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const v = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  return (allowed as readonly string[]).includes(v ?? '') ? (v as T) : fallback;
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

/** Theme and presenter-mode preferences, persisted per browser. */
export function usePreferences() {
  const [theme, setThemeState] = useState<Theme>(() => read('kp.theme', THEMES, 'light'));
  const [presenter, setPresenterState] = useState<boolean>(
    () => localStorage.getItem('kp.presenter') === '1',
  );
  const [navCollapsed, setNavCollapsedState] = useState<boolean>(
    () => localStorage.getItem('kp.nav') === 'collapsed',
  );

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => {
    document.documentElement.dataset.presenter = presenter ? 'on' : 'off';
  }, [presenter]);

  const setTheme = useCallback((t: Theme) => {
    localStorage.setItem('kp.theme', t);
    setThemeState(t);
  }, []);
  const setPresenter = useCallback((on: boolean) => {
    localStorage.setItem('kp.presenter', on ? '1' : '0');
    setPresenterState(on);
  }, []);
  const setNavCollapsed = useCallback((c: boolean) => {
    localStorage.setItem('kp.nav', c ? 'collapsed' : 'expanded');
    setNavCollapsedState(c);
  }, []);
  return { theme, setTheme, presenter, setPresenter, navCollapsed, setNavCollapsed };
}
