import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager, DevSettings } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import he from './locales/he';
import en from './locales/en';
import fr from './locales/fr';
import es from './locales/es';

export type Lang = 'he' | 'en' | 'fr' | 'es';

export const LANGUAGES: { code: Lang; native: string }[] = [
  { code: 'he', native: 'עברית' },
  { code: 'en', native: 'English' },
  { code: 'fr', native: 'Français' },
  { code: 'es', native: 'Español' },
];

const STORAGE_KEY = 'app.language';
const DATE_LOCALE: Record<Lang, string> = { he: 'he-IL', en: 'en-US', fr: 'fr-FR', es: 'es-ES' };

const isLang = (v: unknown): v is Lang => v === 'he' || v === 'en' || v === 'fr' || v === 'es';

i18n.use(initReactI18next).init({
  resources: { he: { translation: he }, en: { translation: en }, fr: { translation: fr }, es: { translation: es } },
  lng: 'he',
  fallbackLng: 'he',
  interpolation: { escapeValue: false },
  returnNull: false,
});

/** The language in use now (always one we ship). */
export const currentLang = (): Lang => (isLang(i18n.language) ? i18n.language : 'he');

/** Locale tag for Intl / toLocale*String, following the app language. */
export const dateLocale = (): string => DATE_LOCALE[currentLang()];

export const isRtlLang = (l: Lang) => l === 'he';

/** Device language if we ship it, else Hebrew. */
function deviceLang(): Lang {
  // Read from React Native itself, so no extra native module is needed.
  const id: string = I18nManager.getConstants().localeIdentifier ?? '';
  const code = id.split(/[_-]/)[0].toLowerCase();
  // Android reports the legacy code "iw" for Hebrew.
  return code === 'iw' ? 'he' : isLang(code) ? code : 'he';
}

function reload() {
  Updates.reloadAsync().catch(() => { DevSettings.reload(); });
}

/**
 * Loads the saved language (or the device's) before the first render. Layout
 * direction is fixed when the app starts, so when it differs from what the
 * language needs, it is switched and the app restarts once.
 * Returns false when a restart is under way (render nothing).
 */
export async function initI18n(): Promise<boolean> {
  let lang: Lang = 'he';
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    lang = isLang(saved) ? saved : deviceLang();
  } catch {
    lang = deviceLang();
  }
  await i18n.changeLanguage(lang);
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL !== isRtlLang(lang)) {
    I18nManager.forceRTL(isRtlLang(lang));
    reload();
    return false;
  }
  return true;
}

/** Switches language; restarts the app when the layout direction changes. */
export async function setAppLanguage(lang: Lang): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => {});
  await i18n.changeLanguage(lang);
  if (I18nManager.isRTL !== isRtlLang(lang)) {
    I18nManager.forceRTL(isRtlLang(lang));
    reload();
  }
}

export default i18n;

/** Chevron pointing the way "forward" goes: left in RTL, right in LTR. */
export const fwdIcon = (outline = false) =>
  ((I18nManager.isRTL ? 'chevron-back' : 'chevron-forward') + (outline ? '-outline' : '')) as any;

/** Chevron for a "back" button: right in RTL, left in LTR. */
export const backIcon = () => (I18nManager.isRTL ? 'chevron-forward' : 'chevron-back') as any;
