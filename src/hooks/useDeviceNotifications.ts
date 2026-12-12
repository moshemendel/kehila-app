import { useEffect, useState } from 'react';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { useAppForegroundTick } from './useAppForegroundTick';

const IS_EXPO_GO = Constants.executionEnvironment === 'storeClient';

/**
 * Whether the phone lets the app post notifications. null while unknown (and
 * always in Expo Go, where there is nothing to warn about). Re-checked every
 * time the app returns to the foreground, so coming back from the system
 * settings picks up the change without a restart.
 */
export function useDeviceNotifications(): boolean | null {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const tick = useAppForegroundTick();

  useEffect(() => {
    if (IS_EXPO_GO) return;
    let cancelled = false;
    Notifications.getPermissionsAsync()
      .then((p) => { if (!cancelled) setAllowed(p.status === 'granted'); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [tick]);

  return allowed;
}
