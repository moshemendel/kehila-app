import { tr } from '../i18n/tr';
import {
  collection, doc, getDocs, getDoc, addDoc, updateDoc, deleteDoc, query, where, serverTimestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import { Business, BusinessDepartment, BusinessType, FoodType, KosherCertificate } from '../types';

const COL = 'businesses';

// Firestore rejects undefined at any depth — recursively replace with null
function sanitize(value: any): any {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sanitize);
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, sanitize(v)]));
}

// ── Food type (meat / dairy / pareve) — from the certificates ───────────────
export const FOOD_TYPE_META: { key: FoodType; label: string; icon: string }[] = [
  { key: 'meat',   get label() { return tr('בשרי'); },  icon: '🥩' },
  { key: 'dairy',  get label() { return tr('חלבי'); },  icon: '🧀' },
  { key: 'pareve', get label() { return tr('פרווה'); }, icon: '🌿' },
];

/**
 * Union of what the active, unexpired certificates and the departments state.
 * The old meat/dairy/pareve entries in `categories` are deliberately ignored:
 * they were not set by a kashrut authority.
 */
export function businessFoodTypes(r: { kosherCertificates?: KosherCertificate[]; departments?: BusinessDepartment[] }): FoodType[] {
  const today = new Date().toISOString().slice(0, 10);
  const found = new Set<FoodType>();
  for (const c of r.kosherCertificates ?? []) {
    if (!c.isActive || (c.validUntil && c.validUntil < today)) continue;
    c.foodTypes?.forEach((t) => found.add(t));
  }
  for (const d of r.departments ?? []) d.foodTypes?.forEach((t) => found.add(t));
  return FOOD_TYPE_META.map((m) => m.key).filter((k) => found.has(k));
}

// ── Category metadata (shared across screens; mirrored in kehila-admin) ─────
export const CATEGORY_META: { key: string; label: string; icon: string }[] = [
  { key: 'pizza',      get label() { return tr('פיצה'); },            icon: '🍕' },
  { key: 'italian',    get label() { return tr('איטלקי'); },          icon: '🍝' },
  { key: 'burger',     get label() { return tr('המבורגר'); },         icon: '🍔' },
  { key: 'grill',      get label() { return tr('שיפודים וגריל'); },   icon: '🍢' },
  { key: 'shawarma',   get label() { return tr('שווארמה'); },         icon: '🥙' },
  { key: 'falafel',    get label() { return tr('פלאפל וחומוס'); },    icon: '🧆' },
  { key: 'asian',      get label() { return tr('אסייתי וסושי'); },    icon: '🍣' },
  { key: 'homefood',   get label() { return tr('אוכל ביתי'); },       icon: '🍲' },
  { key: 'fastfood',   get label() { return tr('מזון מהיר'); },       icon: '🍟' },
  { key: 'cafe',       get label() { return tr('קפה'); },             icon: '☕' },
  { key: 'bakery',     get label() { return tr('מאפייה'); },          icon: '🥐' },
  { key: 'icecream',   get label() { return tr('גלידה וקינוחים'); },  icon: '🍦' },
  { key: 'butcher',    get label() { return tr('אטליז'); },           icon: '🍖' },
  { key: 'fish',       get label() { return tr('דגים'); },            icon: '🐟' },
  { key: 'produce',    get label() { return tr('פירות וירקות'); },    icon: '🥬' },
  { key: 'grocery',    get label() { return tr('סופר ומכולת'); },     icon: '🛒' },
  { key: 'deli',       get label() { return tr('מעדנייה'); },         icon: '🧈' },
  { key: 'prepared',   get label() { return tr('אוכל מוכן'); },       icon: '🍱' },
  { key: 'nuts',       get label() { return tr('פיצוחים'); },         icon: '🥜' },
  { key: 'wine',       get label() { return tr('יין'); },             icon: '🍷' },
  { key: 'vegan',      get label() { return tr('טבעוני'); },          icon: '🌱' },
  { key: 'vegetarian', get label() { return tr('צמחוני'); },          icon: '🥗' },
  { key: 'glutenfree', get label() { return tr('ללא גלוטן'); },       icon: '🌾' },
];

/** Which categories apply where. A key may be in both (bakery, fish). */
export const FOOD_CATEGORIES  = ['pizza', 'italian', 'burger', 'grill', 'shawarma', 'falafel', 'asian', 'homefood', 'fastfood', 'fish', 'cafe', 'bakery', 'icecream'];
export const STORE_CATEGORIES = ['butcher', 'fish', 'produce', 'grocery', 'deli', 'bakery', 'prepared', 'nuts', 'wine'];
export const DIET_CATEGORIES  = ['vegan', 'vegetarian', 'glutenfree'];

/** The "what kind" list for a business type — diet options are separate. */
export function kindCategoriesFor(types: (BusinessType | undefined)[]): string[] {
  if (types.length === 0) return [...new Set([...FOOD_CATEGORIES, ...STORE_CATEGORIES])];
  const keys = types.flatMap((t) => ((t ?? 'serving') === 'store' ? STORE_CATEGORIES
    : (t ?? 'serving') === 'serving' || t === 'catering' ? FOOD_CATEGORIES
    : [...FOOD_CATEGORIES, ...STORE_CATEGORIES]));
  return [...new Set(keys)];
}

/** meat/dairy/pareve once lived in `categories`. Kept in the data (older app
 *  versions read them, and the supervisor reviews them) but never shown. */
export const isLegacyFoodTypeKey = (k: string) => k === 'meat' || k === 'dairy' || k === 'pareve';

/** What kind of place it is — drives the main filter and the badge on the card. */
export const BUSINESS_TYPE_META: { key: BusinessType; label: string; plural: string; icon: string }[] = [
  { key: 'serving',  get label() { return tr('מסעדה / בית קפה'); },   get plural() { return tr('מסעדות ובתי קפה'); }, icon: '🍴' },
  { key: 'store',    get label() { return tr('חנות מזון'); },          get plural() { return tr('חנויות מזון'); },        icon: '🛒' },
  { key: 'catering', get label() { return tr('קייטרינג'); },           get plural() { return tr('קייטרינג'); },           icon: '🍱' },
  { key: 'hall',     get label() { return tr('אולם אירועים'); },       get plural() { return tr('אולמות אירועים'); },     icon: '🎉' },
  { key: 'factory',  get label() { return tr('מפעל'); },               get plural() { return tr('מפעלים'); },             icon: '🏭' },
  { key: 'other',    get label() { return tr('אחר (מלון, בילוי, מוסדות)'); }, get plural() { return tr('אחר'); },        icon: '🏨' },
];
export function businessTypeLabel(t?: BusinessType): string {
  const m = BUSINESS_TYPE_META.find((x) => x.key === (t ?? 'serving')) ?? BUSINESS_TYPE_META[0];
  return `${m.icon} ${m.label}`;
}
/**
 * Every type of the business. A list that no longer contains businessType was
 * left behind by an editor that only knows the single field, so that field wins.
 */
export function businessTypesOf(r: { businessType?: BusinessType; businessTypes?: BusinessType[] }): BusinessType[] {
  const main = r.businessType ?? 'serving';
  return r.businessTypes?.includes(main) ? r.businessTypes : [main];
}
export function businessTypesLabel(r: { businessType?: BusinessType; businessTypes?: BusinessType[] }): string {
  return businessTypesOf(r).map(businessTypeLabel).join(' · ');
}

/** The big buttons of the kashrut screen. A business shows under every one it fits. */
export type BusinessSectionKey = 'eat' | 'shop' | 'catering' | 'factory' | 'hall' | 'synhall';
export interface BusinessSection {
  key: BusinessSectionKey; title: string; icon: string;
  /** For the header, where the button's full title is cut off. */
  short: string;
  types: BusinessType[];
  /** Categories offered by the "kind" filter; none when empty. */
  kinds: string[];
  diet: boolean;
}
export const BUSINESS_SECTIONS: BusinessSection[] = [
  { key: 'eat',      get short() { return tr('מסעדות'); }, get title() { return tr('מסעדות ובתי קפה'); },           icon: 'restaurant-outline', types: ['serving'],          kinds: FOOD_CATEGORIES,  diet: true },
  { key: 'shop',     get short() { return tr('חנויות מזון'); }, get title() { return tr('סופרים, איטליזים ומאפיות'); },  icon: 'cart-outline',       types: ['store'],            kinds: STORE_CATEGORIES, diet: false },
  { key: 'catering', get short() { return tr('קייטרינג'); }, get title() { return tr('קייטרינג ומגשי אירוח'); },      icon: 'fast-food-outline',  types: ['catering'],         kinds: [],               diet: false },
  { key: 'factory',  get short() { return tr('מפעלים'); }, get title() { return tr('מפעלים ומוסדות'); },            icon: 'business-outline',   types: ['factory', 'other'], kinds: [],               diet: false },
  { key: 'hall',     get short() { return tr('אולמות אירועים'); }, get title() { return tr('אולמות אירועים'); },            icon: 'wine-outline',       types: ['hall'],             kinds: [],               diet: false },
  // No certified businesses here: filled from the halls collection only.
  { key: 'synhall',  get short() { return tr('אולמות בתי כנסת'); }, get title() { return tr('אולמות בתי כנסת'); }, icon: 'people-outline',    types: [],                   kinds: [],               diet: false },
];
export function inSection(r: { businessType?: BusinessType; businessTypes?: BusinessType[] }, section: BusinessSection): boolean {
  return businessTypesOf(r).some((t) => section.types.includes(t));
}

// Getters, so the label follows the language in use rather than the one at load.
export const CATEGORY_LABELS: Record<string, string> = Object.defineProperties({}, Object.fromEntries(CATEGORY_META.map((c) => [c.key, { get: () => c.label, enumerable: true }])));
export const CATEGORY_ICONS:  Record<string, string> = Object.fromEntries(CATEGORY_META.map((c) => [c.key, c.icon]));

/** Multi-choice categories, falling back to the legacy single `category`. */
export function allCategoryKeys(r: { categories?: string[]; category?: string }): string[] {
  if (r.categories?.length) return r.categories;
  return r.category ? [r.category] : [];
}
/** The categories to show and filter by (without the legacy meat/dairy/pareve). */
export function businessCategories(r: { categories?: string[]; category?: string }): string[] {
  return allCategoryKeys(r).filter((k) => !isLegacyFoodTypeKey(k));
}

// ── Kashrut certification ───────────────────────────────────────────────────

/** Curated third-party badatzim (consistent spelling → consistent filtering). */
export const BADATZ_LIST: string[] = [
  'בד"ץ בית יוסף',
  'בד"ץ העדה החרדית',
  'בד"ץ בעלז',
  'בד"ץ מהדרין',
  'בד"ץ חתם סופר',
  'בד"ץ רובין',
  'בד"ץ שארית ישראל',
  'בד"ץ אגודת ישראל',
];

const ATTR_TAGS: Record<string, string> = {
  chalav_israel: 'חלב ישראל',
  bishul_israel: 'בישול ישראל',
  glatt:         'גלאט',
};

// Preferred ordering for the kashrut filter chips
const TAG_ORDER = ['רבנות', 'מהדרין', 'חלב ישראל', 'בישול ישראל', 'גלאט'];

export function isLocalRabbanut(c: KosherCertificate): boolean {
  return c.certifierType === 'local_rabbanut'
    || (c.id ?? '').startsWith('cert-local-')          // certs created by this app
    || (!c.certifierType && (c.issuedBy ?? '').includes('רבנות')); // legacy fallback
}

/**
 * The local rabbanut's certificate is the base one: with it paused, no
 * additional certificate (badatz) stands. Pausing an additional one says
 * nothing about the rabbanut.
 */
export function rabbanutPaused(certs: KosherCertificate[]): boolean {
  return certs.some(isLocalRabbanut) && !certs.some(c => isLocalRabbanut(c) && c.isActive);
}

export function withRabbanutRule(certs: KosherCertificate[]): KosherCertificate[] {
  return rabbanutPaused(certs)
    ? certs.map(c => (!isLocalRabbanut(c) && c.isActive ? { ...c, isActive: false } : c))
    : certs;
}

/**
 * One certificate switched on or off. `saved` is what is stored now: switching
 * the rabbanut back on before saving also brings back what its pause took down.
 * After a saved pause, the additional ones are switched on one by one.
 */
export function setCertActive(
  certs: KosherCertificate[], saved: KosherCertificate[], id: string, on: boolean,
): KosherCertificate[] {
  const target = certs.find(c => c.id === id);
  const undo = on && !!target && isLocalRabbanut(target) && !rabbanutPaused(saved);
  return withRabbanutRule(certs.map(c => {
    if (c.id === id) return { ...c, isActive: on };
    return undo && !c.isActive && saved.find(s => s.id === c.id)?.isActive ? { ...c, isActive: true } : c;
  }));
}

/**
 * Filterable kashrut tags for a business, derived from its active certificates:
 *  • local rabbanut (רגיל)   → "רבנות"
 *  • local rabbanut (מהדרין) → "מהדרין"
 *  • each badatz              → its name
 *  • attributes              → "חלב ישראל" / "בישול ישראל" / "גלאט"
 */
export function certificationTags(r: { kosherCertificates?: KosherCertificate[]; departments?: BusinessDepartment[] }): string[] {
  const tags = new Set<string>();
  for (const d of r.departments ?? []) {
    tags.add(d.kosherLevel.includes('mehadrin') ? 'מהדרין' : 'רבנות');
    for (const lvl of d.kosherLevel) if (ATTR_TAGS[lvl]) tags.add(ATTR_TAGS[lvl]);
  }
  for (const c of r.kosherCertificates ?? []) {
    if (!c.isActive) continue;
    if (isLocalRabbanut(c)) {
      tags.add(c.kosherLevel.includes('mehadrin') ? 'מהדרין' : 'רבנות');
    } else if (c.issuedBy) {
      tags.add(c.issuedBy);
      if (c.kosherLevel.includes('mehadrin')) tags.add('מהדרין');
    }
    for (const lvl of c.kosherLevel) {
      if (ATTR_TAGS[lvl]) tags.add(ATTR_TAGS[lvl]);
    }
  }
  return [...tags];
}

// ── Per-cert change detection (for kashrut update alerts) ───────────────────

export interface CertChange {
  direction: 'up' | 'down';
  certType: 'local_rabbanut' | 'badatz';
  tags: string[];
  note?: string;
}

/**
 * Compares old vs new cert arrays and returns one CertChange per meaningful
 * difference — one for the rabbanut (level/active change) and one per badatz
 * added or removed.  Never conflates the two.
 */
export function detectCertChanges(
  oldCerts: KosherCertificate[],
  newCerts: KosherCertificate[],
): CertChange[] {
  const changes: CertChange[] = [];

  // ── Local rabbanut ──────────────────────────────────────────────────────
  // The rabbanut cert is ALWAYS first in the array — that's the only reliable
  // invariant for old data that may lack certifierType or a recognisable name.
  // isLocalRabbanut is tried first; position is the fallback.
  const oldRab = oldCerts.find(isLocalRabbanut) ?? oldCerts[0];
  const newRab = newCerts.find(isLocalRabbanut) ?? newCerts[0];
  const wasActive   = oldRab?.isActive ?? false;
  const isActive    = newRab?.isActive ?? false;
  const wasMehadrin = (oldRab?.kosherLevel ?? []).includes('mehadrin');
  const isMehadrin  = (newRab?.kosherLevel ?? []).includes('mehadrin');

  if (wasActive !== isActive) {
    changes.push({
      direction: isActive ? 'up' : 'down',
      certType: 'local_rabbanut',
      tags: [isActive ? 'הופעלה' : 'הושבתה'],
    });
  } else if (wasActive && isActive && wasMehadrin !== isMehadrin) {
    changes.push({
      direction: isMehadrin ? 'up' : 'down',
      certType: 'local_rabbanut',
      tags: [isMehadrin ? 'מהדרין' : 'רגיל'],
    });
  }

  // ── Badatz — everything that is NOT the rabbanut cert ──────────────────
  // Use object identity to exclude whichever cert was resolved as rabbanut above.
  const oldBadatz = oldCerts.filter((c) => c !== oldRab);
  const newBadatz = newCerts.filter((c) => c !== newRab);
  const rabbanutStillActive = isActive; // rabbanut state after the save

  // Removed / deactivated
  for (const old of oldBadatz) {
    if (!old.isActive) continue;
    const match = newBadatz.find((n) => n.id === old.id || n.issuedBy === old.issuedBy);
    if (!match || !match.isActive) {
      changes.push({
        direction: 'down',
        certType: 'badatz',
        tags: [old.issuedBy || 'בד"ץ'],
        note: rabbanutStillActive ? 'כשרות הרבנות בתוקף' : undefined,
      });
    }
  }

  // Added / reactivated
  for (const nw of newBadatz) {
    if (!nw.isActive) continue;
    const match = oldBadatz.find((o) => o.id === nw.id || o.issuedBy === nw.issuedBy);
    if (!match || !match.isActive) {
      changes.push({
        direction: 'up',
        certType: 'badatz',
        tags: [nw.issuedBy || 'בד"ץ'],
      });
    }
  }

  return changes;
}

/** Sort tags with the common ones first, badatzim after (alpha). */
export function sortCertTags(tags: string[]): string[] {
  return [...tags].sort((a, b) => {
    const ia = TAG_ORDER.indexOf(a), ib = TAG_ORDER.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.localeCompare(b, 'he');
  });
}

export async function getBusinessesByCity(cityId: string): Promise<Business[]> {
  const q = query(collection(db, COL), where('cityId', '==', cityId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as Business));
}

export async function getBusiness(id: string): Promise<Business | null> {
  const snap = await getDoc(doc(db, COL, id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as Business;
}

export async function updateBusiness(id: string, data: Partial<Business>): Promise<void> {
  // `id` is the document's name, not a field: a whole-business form carries it,
  // and the rules refuse a save that adds it with any other value.
  const { id: _id, ...fields } = data;
  await updateDoc(doc(db, COL, id), { ...sanitize(fields), updatedAt: serverTimestamp() });
}

export async function addBusiness(data: Omit<Business, 'id'>): Promise<string> {
  const ref = await addDoc(collection(db, COL), { ...sanitize(data), updatedAt: serverTimestamp() });
  return ref.id;
}

export async function deleteBusiness(id: string): Promise<void> {
  await deleteDoc(doc(db, COL, id));
}

export async function updateKosherCertificates(
  businessId: string,
  certificates: KosherCertificate[]
): Promise<void> {
  await updateDoc(doc(db, COL, businessId), {
    kosherCertificates: sanitize(certificates),
    updatedAt: serverTimestamp(),
  });
}
