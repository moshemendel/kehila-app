import type { Ionicons } from '@expo/vector-icons';
import { Colors } from './theme';
import i18n from '../i18n';

/**
 * The quick-access cards a resident can put on the home screen. Each is named
 * after the module (and tab) it belongs to, so a city that holds the module
 * back holds the card back with it.
 */
export type HomeCardId = 'PrayerTimes' | 'Synagogues' | 'Shiurim' | 'Zmanim';

export const HOME_CARDS: Record<HomeCardId, {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}> = {
  PrayerTimes: { get title() { return i18n.t('zman.card_prayer'); },    icon: 'time',     color: Colors.shacharit },
  Synagogues:  { get title() { return i18n.t('zman.card_synagogues'); },  icon: 'business', color: Colors.primary   },
  Shiurim:     { get title() { return i18n.t('zman.card_shiurim'); },   icon: 'book',     color: Colors.events    },
  Zmanim:      { get title() { return i18n.t('zman.card_zmanim'); },       icon: 'sunny',    color: Colors.gold      },
};

/** What the home screen shows until the resident changes it. */
export const DEFAULT_HOME_CARDS: HomeCardId[] = ['PrayerTimes'];

export function isHomeCardId(value: unknown): value is HomeCardId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(HOME_CARDS, value);
}

/**
 * A saved list as this version understands it: unknown and repeated ids are
 * dropped. An empty list is a choice and stays empty; anything that is not a
 * list falls back to the default.
 */
export function sanitizeHomeCards(saved: unknown): HomeCardId[] {
  if (!Array.isArray(saved)) return DEFAULT_HOME_CARDS;
  return Array.from(new Set(saved.filter(isHomeCardId)));
}

/**
 * Moves a card one place among the cards on screen. Cards the city currently
 * hides keep their slots, so a move never appears to do nothing.
 */
export function moveHomeCard(
  cards: HomeCardId[], id: HomeCardId, step: -1 | 1, onScreen: HomeCardId[],
): HomeCardId[] {
  const other = onScreen[onScreen.indexOf(id) + step];
  if (!onScreen.includes(id) || !other) return cards;
  return cards.map((c) => (c === id ? other : c === other ? id : c));
}
