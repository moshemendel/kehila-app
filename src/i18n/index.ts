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

/** Restarts the app. Resolves false when the restart could not be started. */
async function reload(): Promise<boolean> {
  try {
    await Updates.reloadAsync();
    return true;
  } catch {
    try { DevSettings.reload(); return true; } catch { return false; }
  }
}

/**
 * Sets the layout direction for the next start. `forceRTL(false)` alone is not
 * enough: it only means "not forced", and Android then falls back to the
 * device language. On a Hebrew phone that is still RTL, so an LTR app language
 * never took effect and the app restarted forever. Direction is therefore
 * pinned both ways: allowRTL decides whether the device language may impose
 * RTL, forceRTL whether we impose it.
 */
function applyDirection(rtl: boolean) {
  I18nManager.allowRTL(rtl);
  I18nManager.forceRTL(rtl);
}

/** Remembers the language we already restarted for, to never restart in a loop. */
const DIR_TRIED_KEY = 'app.language.dirTried';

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
  if (I18nManager.isRTL !== isRtlLang(lang)) {
    // One restart per language at most; if the direction still does not match
    // after it, show the app anyway instead of restarting forever.
    const tried = await AsyncStorage.getItem(DIR_TRIED_KEY).catch(() => null);
    if (tried !== lang) {
      await AsyncStorage.setItem(DIR_TRIED_KEY, lang).catch(() => {});
      applyDirection(isRtlLang(lang));
      if (await reload()) return false;
    }
    return true;
  }
  AsyncStorage.removeItem(DIR_TRIED_KEY).catch(() => {});
  return true;
}

/** Switches language; restarts the app when the layout direction changes. */
export async function setAppLanguage(lang: Lang): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => {});
  await i18n.changeLanguage(lang);
  if (I18nManager.isRTL !== isRtlLang(lang)) {
    await AsyncStorage.removeItem(DIR_TRIED_KEY).catch(() => {});
    applyDirection(isRtlLang(lang));
    await reload();
  }
}

export default i18n;

/** Chevron pointing the way "forward" goes: left in RTL, right in LTR. */
export const fwdIcon = (outline = false) =>
  ((I18nManager.isRTL ? 'chevron-back' : 'chevron-forward') + (outline ? '-outline' : '')) as any;

/** Chevron for a "back" button: right in RTL, left in LTR. */
export const backIcon = () => (I18nManager.isRTL ? 'chevron-forward' : 'chevron-back') as any;
