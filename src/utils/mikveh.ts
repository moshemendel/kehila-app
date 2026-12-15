import { tr } from '../i18n/tr';
import type { Mikveh, MikvehAudience, MikvehFeature } from '../types';

/** Display order — also the order of the tiles on the mikveh screen. */
export const MIKVEH_AUDIENCES: MikvehAudience[] = ['women', 'men', 'kelim'];

import type { Ionicons } from '@expo/vector-icons';
type IconName = keyof typeof Ionicons.glyphMap;

/** One icon per audience — the tiles, the card and the detail screen all use these. */
export const MIKVEH_AUDIENCE_ICON: Record<MikvehAudience, IconName> = {
  women: 'woman-outline', men: 'man-outline', kelim: 'restaurant-outline',
};

export function mikvehAudienceLabel(a: MikvehAudience): string {
  return a === 'women' ? tr("נשים") : a === 'men' ? tr("גברים") : tr("כלים");
}

/**
 * Who a mikveh serves. `audiences` is the source of truth; a mikveh saved before
 * it existed falls back to its single `type`.
 */
export function mikvehAudiences(m: Pick<Mikveh, 'type' | 'audiences'>): MikvehAudience[] {
  if (m.audiences?.length) return MIKVEH_AUDIENCES.filter((a) => m.audiences!.includes(a));
  return m.type === 'both' ? ['women', 'men'] : [m.type === 'men' ? 'men' : 'women'];
}

/**
 * The legacy `type` for a set of audiences. App builds already in the stores read
 * only `type`, so it keeps being written alongside `audiences`. A mikveh for
 * utensils alone is neither a women's nor a men's one: 'both' keeps old builds
 * from listing it under women.
 */
export function typeFromAudiences(a: MikvehAudience[]): Mikveh['type'] {
  const w = a.includes('women'), m = a.includes('men');
  if (w && m) return 'both';
  if (m) return 'men';
  if (w) return 'women';
  return 'both';
}

/** "נשים · גברים · כלים" */
export function mikvehTypeLabel(m: Pick<Mikveh, 'type' | 'audiences'>): string {
  return mikvehAudiences(m).map(mikvehAudienceLabel).join(' · ');
}

export function mikvehIcon(m: Pick<Mikveh, 'type' | 'audiences'>): IconName {
  const a = mikvehAudiences(m);
  return a.length > 1 ? 'water-outline' : MIKVEH_AUDIENCE_ICON[a[0]];
}

/** Amenity tags, in display order. */
export const MIKVEH_FEATURES: MikvehFeature[] = ['parking', 'bath', 'accessible', 'duty', 'freeBride'];

export const MIKVEH_FEATURE_ICON: Record<MikvehFeature, IconName> = {
  parking: 'car-outline', bath: 'water-outline', accessible: 'accessibility-outline',
  duty: 'time-outline', freeBride: 'gift-outline',
};

export function mikvehFeatureLabel(f: MikvehFeature): string {
  switch (f) {
    case 'parking': return tr("חניה");
    case 'bath': return tr("אמבטיה");
    case 'accessible': return tr("נגיש");
    case 'duty': return tr("מקווה תורן");
    default: return tr("חינם לכלה בשנה ראשונה");
  }
}
