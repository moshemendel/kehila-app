import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_HOME_CARDS, HomeCardId, sanitizeHomeCards } from '../utils/homeCards';

const STORAGE_KEY = 'home.cards.v1';

/**
 * The resident's home-screen cards, in order, remembered on this device.
 *
 * `cards` is null until the saved choice has been read. Starting from the
 * default instead would flash a card the resident removed on every launch,
 * which is why this is not useStoredState.
 */
export function useHomeCards() {
  const [cards, setCards] = useState<HomeCardId[] | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => setCards(raw === null ? DEFAULT_HOME_CARDS : sanitizeHomeCards(JSON.parse(raw))))
      .catch(() => setCards(DEFAULT_HOME_CARDS));
  }, []);

  const save = useCallback((next: HomeCardId[]) => {
    setCards(next);
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  return { cards, save };
}
