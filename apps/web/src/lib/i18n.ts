import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LANG, type Lang } from '@khel/i18n/lang';
import en from '@khel/i18n/locales/en.json';

const STORAGE_KEY = 'kp.lang';

export function storedLanguage(): Lang {
  const v = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  return v === 'hi' || v === 'en' ? v : DEFAULT_LANG;
}

/**
 * English ships with the app; Hindi is fetched the first time it is needed, so English users do not
 * download it (NFR-PERF-04). English stays the fallback for any key.
 */
export const i18n = i18next.createInstance();
void i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  partialBundledLanguages: true,
  lng: DEFAULT_LANG,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});

const applyHtmlLang = (lang: string) => {
  if (typeof document !== 'undefined') document.documentElement.lang = lang === 'hi' ? 'hi' : 'en';
};

/** Loads a language's strings once (Hindi is a separate chunk). */
export async function loadLanguage(lang: Lang): Promise<void> {
  if (lang === 'hi' && !i18n.hasResourceBundle('hi', 'translation')) {
    const hi = (await import('@khel/i18n/locales/hi.json')).default;
    i18n.addResourceBundle('hi', 'translation', hi, true, true);
  }
}

/** Switches to the saved language: before the first render, so a Hindi user never sees English flash. */
export async function startLanguage(): Promise<void> {
  const lang = storedLanguage();
  await loadLanguage(lang).catch(() => undefined); // offline without the chunk cached: stay in English
  if (i18n.hasResourceBundle(lang, 'translation')) await i18n.changeLanguage(lang);
  applyHtmlLang(i18n.language);
}

/** Use the account default until the user chooses a language on this device. */
export async function applyAccountLanguage(lang: Lang, active: () => boolean): Promise<void> {
  if (localStorage.getItem(STORAGE_KEY) || i18n.language === lang) return;
  await loadLanguage(lang);
  if (!active() || localStorage.getItem(STORAGE_KEY)) return;
  await i18n.changeLanguage(lang);
  applyHtmlLang(lang);
}

export async function setLanguage(lang: Lang): Promise<void> {
  localStorage.setItem(STORAGE_KEY, lang);
  await loadLanguage(lang);
  await i18n.changeLanguage(lang);
  applyHtmlLang(lang);
}

applyHtmlLang(i18n.language);
