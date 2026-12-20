import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_HOME_CARDS, HomeCardId, addHomeCard, sanitizeHomeCards } from '../utils/homeCards';

const STORAGE_KEY = 'home.cards.v1';
// Set once the siddur card was put on a list saved before it existed, so that
// a resident who then removes it does not get it back.
const SIDDUR_KEY = 'home.cards.siddurOffered';

// One list for the whole app: the home screen stays mounted underneath the
// preferences screen, and both arrange the same cards.
let current: HomeCardId[] | null = null;
let loading = false;
const listeners = new Set<() => void>();

function publish(next: HomeCardId[]) {
  current = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function load() {
  if (current || loading) return;
  loading = true;
  Promise.all([AsyncStorage.getItem(STORAGE_KEY), AsyncStorage.getItem(SIDDUR_KEY)])
    .then(([raw, offered]) => {
      const saved = raw === null ? DEFAULT_HOME_CARDS : sanitizeHomeCards(JSON.parse(raw));
      if (offered) return publish(saved);
      save(addHomeCard(saved, 'Brachot'));
      AsyncStorage.setItem(SIDDUR_KEY, '1').catch(() => {});
    })
    .catch(() => publish(DEFAULT_HOME_CARDS))
    .finally(() => { loading = false; });
}

function save(next: HomeCardId[]) {
  publish(next);
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
}

/**
 * The resident's home-screen cards, in order, remembered on this device.
 *
 * `cards` is null until the saved choice has been read. Starting from the
 * default instead would flash a card the resident removed on every launch,
 * which is why this is not useStoredState.
 */
export function useHomeCards() {
  const cards = useSyncExternalStore(subscribe, () => current);
  useEffect(load, []);
  return { cards, save };
}
