import { AppState } from 'react-native';
import * as Updates from 'expo-updates';
import { AppAlert as Alert } from '../components/AppAlert';
import { tr } from '../i18n/tr';

/** How often a return from the background checks again. */
const CHECK_EVERY_MS = 30 * 60_000;

/**
 * Looks for an OTA update at startup and whenever the app comes back from the
 * background, downloads it, and offers to restart into it. Without this an
 * update only loads on the next cold start, which for an app left in memory
 * can be days away.
 *
 * "אחר כך" is safe: the downloaded update loads on the next cold start anyway,
 * and "האפליקציה עודכנה" (see whatsNew.ts) greets the person then.
 *
 * Each update is offered once per run. Skipped in development.
 */
export function watchOtaUpdates(): () => void {
  if (__DEV__ || !Updates.isEnabled) return () => {};

  let lastCheck = 0;
  let busy = false;
  let offered: string | null = null;

  const check = async () => {
    if (busy || Date.now() - lastCheck < CHECK_EVERY_MS) return;
    busy = true;
    lastCheck = Date.now();
    try {
      const found = await Updates.checkForUpdateAsync();
      if (!found.isAvailable) return;
      const fetched = await Updates.fetchUpdateAsync();
      const id = fetched.manifest?.id;
      if (!id || id === Updates.updateId || id === offered) return;
      offered = id;
      Alert.alert(
        tr("יש עדכון מוכן"),
        tr("גרסה חדשה של האפליקציה הורדה. להפעיל מחדש כדי להשתמש בה?"),
        [
          { text: tr("הפעלה מחדש"), onPress: () => { Updates.reloadAsync().catch(() => {}); } },
          { text: tr("אחר כך"), style: 'cancel' },
        ],
      );
    } catch {
      // offline, or the server is unreachable: try again next time
    } finally {
      busy = false;
    }
  };

  check();
  const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
  return () => sub.remove();
}
