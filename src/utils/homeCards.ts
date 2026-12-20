import type { Ionicons } from '@expo/vector-icons';
import { Colors } from './theme';
import i18n from '../i18n';
import { tr } from '../i18n/tr';
import type { Preferences } from '../types';

/**
 * The quick-access cards a resident can put on the home screen. Each is named
 * after the module (and tab) it belongs to, so a city that holds the module
 * back holds the card back with it.
 */
export type QuickCardId = 'PrayerTimes' | 'Synagogues' | 'Shiurim' | 'Zmanim' | 'Brachot';

/**
 * The calendar's own cards. Each appears only in its season; whether it is
 * wanted at all is a preference, and only its place is kept with the list.
 */
export type SeasonalCardId = 'Omer' | 'Hanukkah' | 'Selichot' | 'Shabbat' | 'YomTov' | 'Fast';

export type HomeCardId = QuickCardId | SeasonalCardId;

export const SEASONAL_PREF: Record<SeasonalCardId,
  'omerCard' | 'hanukkahCard' | 'selichotCard' | 'shabbatCard' | 'yomTovCard' | 'fastCard'> = {
  Omer: 'omerCard', Hanukkah: 'hanukkahCard', Selichot: 'selichotCard',
  Shabbat: 'shabbatCard', YomTov: 'yomTovCard', Fast: 'fastCard',
} satisfies Record<SeasonalCardId, keyof Preferences>;

// Where a seasonal card sits until it is moved: above the resident's cards, or below them.
const LEADING: SeasonalCardId[] = ['Omer', 'Hanukkah', 'Selichot'];
const TRAILING: SeasonalCardId[] = ['Shabbat', 'YomTov', 'Fast'];

export function isSeasonalCard(id: HomeCardId): id is SeasonalCardId {
  return Object.prototype.hasOwnProperty.call(SEASONAL_PREF, id);
}

export const HOME_CARDS: Record<HomeCardId, {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  /** When a seasonal card shows up. */
  when?: string;
}> = {
  PrayerTimes: { get title() { return i18n.t('zman.card_prayer'); },    icon: 'time',     color: Colors.shacharit },
  Synagogues:  { get title() { return i18n.t('zman.card_synagogues'); },  icon: 'business', color: Colors.primary   },
  Shiurim:     { get title() { return i18n.t('zman.card_shiurim'); },   icon: 'book',     color: Colors.events    },
  Zmanim:      { get title() { return i18n.t('zman.card_zmanim'); },       icon: 'sunny',    color: Colors.gold      },
  Brachot:     { get title() { return tr('סידור'); },       icon: 'reader',   color: Colors.primary   },
  Omer:        { get title() { return tr('ספירת העומר'); }, icon: 'leaf',      color: Colors.gold, get when() { return tr('מפסח עד שבועות'); } },
  Hanukkah:    { get title() { return tr('חנוכה'); },       icon: 'flame',     color: Colors.gold, get when() { return tr('בימי חנוכה'); } },
  Selichot:    { get title() { return tr('סליחות'); },      icon: 'moon',      color: Colors.gold, get when() { return tr('בתקופת הסליחות'); } },
  Shabbat:     { get title() { return tr('שבת'); },         icon: 'wine',      color: Colors.gold, get when() { return tr('לקראת שבת'); } },
  YomTov:      { get title() { return tr('חגים'); },        icon: 'star',      color: Colors.gold, get when() { return tr('לקראת חג'); } },
  Fast:        { get title() { return tr('צומות'); },       icon: 'hourglass', color: Colors.gold, get when() { return tr('לקראת צום'); } },
};

/** What the home screen shows until the resident changes it. */
export const DEFAULT_HOME_CARDS: HomeCardId[] = [...LEADING, 'PrayerTimes', 'Brachot', ...TRAILING];

export function isHomeCardId(value: unknown): value is HomeCardId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(HOME_CARDS, value);
}

export function isQuickCardId(value: unknown): value is QuickCardId {
  return isHomeCardId(value) && !isSeasonalCard(value);
}

/**
 * A saved list as this version understands it: unknown and repeated ids are
 * dropped. An empty list is a choice and stays empty; anything that is not a
 * list falls back to the default.
 */
export function sanitizeHomeCards(saved: unknown): HomeCardId[] {
  if (!Array.isArray(saved)) return DEFAULT_HOME_CARDS;
  const known = Array.from(new Set(saved.filter(isHomeCardId)));
  // A list saved before the seasonal cards could be moved lacks them.
  const missing = (ids: SeasonalCardId[]) => ids.filter((id) => !known.includes(id));
  return [...missing(LEADING), ...known, ...missing(TRAILING)];
}

/** Adds a quick card under the resident's other cards, above the trailing seasonal ones. */
export function addHomeCard(cards: HomeCardId[], id: HomeCardId): HomeCardId[] {
  if (cards.includes(id)) return cards;
  const lastQuick = cards.reduce((at, c, i) => (isQuickCardId(c) ? i : at), -1);
  const firstTrailing = cards.findIndex((c) => (TRAILING as HomeCardId[]).includes(c));
  const at = lastQuick >= 0 ? lastQuick + 1 : firstTrailing >= 0 ? firstTrailing : cards.length;
  return [...cards.slice(0, at), id, ...cards.slice(at)];
}

/** Puts the cards on screen in a new order; hidden cards keep their slots. */
export function reorderHomeCards(cards: HomeCardId[], onScreen: HomeCardId[]): HomeCardId[] {
  let next = 0;
  return cards.map((c) => (onScreen.includes(c) ? onScreen[next++] : c));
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
