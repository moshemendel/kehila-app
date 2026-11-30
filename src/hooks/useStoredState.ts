import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * State that is remembered on this device. Starts as `initial` and takes the
 * saved value when it has been read, unless it was already changed by then.
 */
export function useStoredState<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(initial);
  const changed = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((raw) => { if (raw !== null && !changed.current) setValue(JSON.parse(raw) as T); })
      .catch(() => {});
  }, [key]);

  const save = useCallback((next: T) => {
    changed.current = true;
    setValue(next);
    AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => {});
  }, [key]);

  return [value, save];
}
