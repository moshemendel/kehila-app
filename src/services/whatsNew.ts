import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import { AppAlert as Alert } from '../components/AppAlert';
import { WHATS_NEW, whatsNewText } from '../config/whatsNew';
import { tr } from '../i18n/tr';

/** The newest WHATS_NEW id this phone has already seen (or had no need to see). */
const SEEN_KEY = 'whatsNew.seenId';

/**
 * Shows "האפליקציה עודכנה" once, the first time an OTA update carrying a new
 * top WHATS_NEW entry runs.
 *
 * A launch of the bundle built into the install (a fresh install or a store
 * update) marks it as seen without showing it: the person got the whole
 * version from the store, and the same entry arriving again later in an OTA
 * should not greet them then either.
 *
 * Skipped in development, where every reload is a "new" bundle.
 */
export async function showWhatsNewOnce(): Promise<void> {
  const latest = WHATS_NEW[0];
  if (__DEV__ || !Updates.isEnabled || !latest) return;
  try {
    if ((await AsyncStorage.getItem(SEEN_KEY)) === latest.id) return;
    await AsyncStorage.setItem(SEEN_KEY, latest.id);
  } catch {
    return; // without a record the notice would repeat on every launch
  }
  if (Updates.isEmbeddedLaunch) return;
  Alert.alert(tr("האפליקציה עודכנה"), whatsNewText(latest));
}
