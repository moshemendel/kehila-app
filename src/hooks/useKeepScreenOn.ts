import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

/**
 * Keeps the screen from dimming while a reading screen is in front. People
 * read these pages without touching the phone, so the system timeout would
 * switch it off mid-text. Released when the screen loses focus or unmounts.
 */
export function useKeepScreenOn(tag: string) {
  useFocusEffect(
    useCallback(() => {
      activateKeepAwakeAsync(tag).catch(() => {});
      return () => {
        deactivateKeepAwake(tag).catch(() => {});
      };
    }, [tag]),
  );
}
