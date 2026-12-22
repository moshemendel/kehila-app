import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import { AppAlert as Alert } from '../components/AppAlert';
import { WHATS_NEW } from '../config/whatsNew';
import { currentLang } from '../i18n';
import { tr } from '../i18n/tr';

/** The WHATS_NEW id this phone has already seen (or had no need to see). */
const SEEN_KEY = 'whatsNew.seenId';

/**
 * Shows "האפליקציה עודכנה" once, the first time an OTA update carrying a new
 * WHATS_NEW runs.
 *
 * A launch of the bundle built into the install (a fresh install or a store
 * update) marks the text as seen without showing it: the person got the whole
 * version from the store, and the same text arriving again later in an OTA
 * should not greet them then either.
 *
 * Skipped in development, where every reload is a "new" bundle.
 */
export async function showWhatsNewOnce(): Promise<void> {
  if (__DEV__ || !Updates.isEnabled || !WHATS_NEW) return;
  const { id, text } = WHATS_NEW;
  try {
    if ((await AsyncStorage.getItem(SEEN_KEY)) === id) return;
    await AsyncStorage.setItem(SEEN_KEY, id);
  } catch {
    return; // without a record the notice would repeat on every launch
  }
  if (Updates.isEmbeddedLaunch) return;
  const lang = currentLang();
  Alert.alert(tr("האפליקציה עודכנה"), (lang === 'he' ? undefined : text[lang]) ?? text.he);
}
