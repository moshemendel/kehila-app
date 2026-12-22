import { AppState } from 'react-native';
import * as Updates from 'expo-updates';
import { AppAlert as Alert } from '../components/AppAlert';
import { tr } from '../i18n/tr';

/** How often a return from the background checks again. */
const CHECK_EVERY_MS = 30 * 60_000;

/** False in development and wherever expo-updates is off: there is nothing to check. */
export const otaChecksAvailable = (): boolean => !__DEV__ && Updates.isEnabled;

/** The update id offered this run, so the automatic check does not repeat it. */
let offered: string | null = null;
let busy: Promise<string | null> | null = null;

/**
 * Checks the server and downloads a newer update if there is one. Returns its
 * id, or null when the phone already runs the newest. Throws when the server
 * cannot be reached. Concurrent callers share one check.
 */
function fetchNewer(): Promise<string | null> {
  busy ??= (async () => {
    try {
      const found = await Updates.checkForUpdateAsync();
      if (!found.isAvailable) return null;
      const fetched = await Updates.fetchUpdateAsync();
      const id = fetched.manifest?.id;
      return id && id !== Updates.updateId ? id : null;
    } finally {
      busy = null;
    }
  })();
  return busy;
}

function offerRestart(id: string) {
  offered = id;
  Alert.alert(
    tr("יש עדכון מוכן"),
    tr("גרסה חדשה של האפליקציה הורדה. להפעיל מחדש כדי להשתמש בה?"),
    [
      { text: tr("הפעלה מחדש"), onPress: () => { Updates.reloadAsync().catch(() => {}); } },
      { text: tr("אחר כך"), style: 'cancel' },
    ],
  );
}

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
  if (!otaChecksAvailable()) return () => {};

  let lastCheck = 0;
  const check = async () => {
    if (Date.now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = Date.now();
    try {
      const id = await fetchNewer();
      if (id && id !== offered) offerRestart(id);
    } catch {
      // offline, or the server is unreachable: try again next time
    }
  };

  check();
  const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
  return () => sub.remove();
}

/**
 * The About screen's "בדיקת עדכונים": checks now, and when an update is found
 * offers the restart even if it was offered before, since the person asked.
 */
export async function checkForOtaUpdateNow(): Promise<'unavailable' | 'latest' | 'ready' | 'error'> {
  if (!otaChecksAvailable()) return 'unavailable';
  try {
    const id = await fetchNewer();
    if (!id) return 'latest';
    offerRestart(id);
    return 'ready';
  } catch {
    return 'error';
  }
}
