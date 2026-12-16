import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';
import * as Application from 'expo-application';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { navigationRef } from '../navigation/navigationRef';
import { parseInstallReferrer, parseSynagogueUrl } from '../utils/synagogueLinks';

// Play keeps returning the same referrer for as long as the app stays
// installed, so it is acted on once.
const REFERRER_KEY = 'kehila_install_referrer_seen_v1';

async function synagogueFromInstall(): Promise<string | null> {
  if (Platform.OS !== 'android') return null;
  try {
    if (await AsyncStorage.getItem(REFERRER_KEY)) return null;
    const referrer = await Application.getInstallReferrerAsync();
    await AsyncStorage.setItem(REFERRER_KEY, '1');
    return parseInstallReferrer(referrer);
  } catch {
    // No Play Store on the device, or it did not answer: try again next launch.
    return null;
  }
}

/**
 * Opens a synagogue's page from its barcode: a link that launched or woke the
 * app, or the Play referrer on the first launch after installing from it.
 *
 * `ready` is "the splash is gone", i.e. the navigator is about to mount.
 */
export function useSynagogueLinks(ready: boolean) {
  const [synagogueId, setSynagogueId] = useState<string | null>(null);

  useEffect(() => {
    const take = (url: string | null) => {
      const id = parseSynagogueUrl(url);
      if (id) setSynagogueId(id);
    };
    Linking.getInitialURL()
      .then(async (url) => {
        if (parseSynagogueUrl(url)) return take(url);
        const installed = await synagogueFromInstall();
        if (installed) setSynagogueId(installed);
      })
      .catch(() => {});
    const sub = Linking.addEventListener('url', (e) => take(e.url));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!ready || !synagogueId) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const go = () => {
      if (navigationRef.isReady()) {
        navigationRef.navigate('SynagogueDetail', { synagogueId });
        setSynagogueId(null);
      } else if (tries++ < 30) timer = setTimeout(go, 100);
    };
    go();
    return () => clearTimeout(timer);
  }, [ready, synagogueId]);
}
