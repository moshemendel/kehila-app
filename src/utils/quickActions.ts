import AsyncStorage from '@react-native-async-storage/async-storage';
import * as QuickActions from 'expo-quick-actions';
import PinnedShortcut from '../../modules/pinned-shortcut';
import { navigationRef } from '../navigation/navigationRef';
import { tr } from '../i18n/tr';

// Shortcuts to parts of the siddur: up to four behind a long press on the app's
// icon, chosen by the resident, and on Android single icons on the home screen.

const TITLES: Record<string, string> = {
  morning: 'ברכות השחר',
  tefilot: 'תפילות',
  tanach: 'תנ״ך',
  shnayim: 'שניים מקרא',
  birkat: 'ברכת המזון',
  meein: 'ברכה מעין שלוש',
  nefashot: 'בורא נפשות',
  short: 'ברכות הנהנין, הריח והראייה',
  derech: 'תפילת הדרך',
  maaser: 'תרומות ומעשרות',
  more: 'ברכות ותפילות נוספות',
  bedtime: 'קריאת שמע על המיטה',
};

const STORAGE_KEY = 'shortcuts.v1';
const DEFAULT = ['tefilot', 'shnayim'];
/** More than this and some launchers leave the last ones out. */
const MAX = 4;

async function chosen(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const saved: unknown = raw === null ? DEFAULT : JSON.parse(raw);
    return Array.isArray(saved) ? saved.filter((id) => id in TITLES) : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

/** Puts the chosen shortcuts behind the app's icon, in the current language. */
export async function setShortcuts(): Promise<void> {
  const ids = await chosen();
  await QuickActions.setItems(ids.map((id) => ({
    id, title: tr(TITLES[id]), icon: `shortcut_${id}`, params: { section: id },
  }))).catch(() => {});
}

export async function isShortcut(id: string): Promise<boolean> {
  return (await chosen()).includes(id);
}

/** Adds or removes one; false when there is no room to add it. */
export async function toggleShortcut(id: string): Promise<boolean> {
  const ids = await chosen();
  const has = ids.includes(id);
  if (!has && ids.length >= MAX) return false;
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(has ? ids.filter((i) => i !== id) : [...ids, id]));
  await setShortcuts();
  return true;
}

export function canPin(): boolean {
  return PinnedShortcut?.isSupported() ?? false;
}

/** Asks Android to put an icon for this part on the home screen. */
export function pinShortcut(id: string): void {
  PinnedShortcut?.pin(id, tr(TITLES[id]), `shortcut_${id}`).catch(() => {});
}

let pending: string | null = null;

/** Opens the chosen part of the siddur once the signed-in screens exist: a
 *  shortcut can start the app before navigation and sign-in are ready. */
export function openPendingShortcut(): void {
  if (!pending || !navigationRef.isReady()) return;
  if (!navigationRef.getRootState()?.routeNames?.includes('Brachot')) return;
  const section = pending;
  pending = null;
  navigationRef.navigate('Brachot', { section });
}

function choose(action: QuickActions.Action | undefined): void {
  const section = action?.params?.section;
  if (typeof section !== 'string') return;
  pending = section;
  openPendingShortcut();
}

/** Listens for a chosen shortcut; call once. */
export function listenToShortcuts(): () => void {
  choose(QuickActions.initial);
  const sub = QuickActions.addListener(choose);
  return () => sub.remove();
}
