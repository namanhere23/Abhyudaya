import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import { DEFAULT_LANG, resources, type Lang } from '@khel/i18n';

/** Hindi when the phone is set to Hindi, otherwise English; the user can switch in More. */
export function deviceLanguage(): Lang {
  return getLocales()[0]?.languageCode === 'hi' ? 'hi' : DEFAULT_LANG;
}

export const i18n = i18next.createInstance();
void i18n.use(initReactI18next).init({
  resources,
  lng: deviceLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
});
