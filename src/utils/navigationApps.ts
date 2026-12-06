import { Linking, Platform } from 'react-native';
import { Area } from '../types';
import { tr } from '../i18n/tr';

/**
 * Opening a destination in whatever navigation app the user prefers.
 *
 * ANDROID uses the OS app chooser via a `geo:` URI. That's deliberate: the
 * chooser lists every installed app that handles navigation — Waze, Google
 * Maps, Moovit, offline map apps — which a hardcoded list never could, and it
 * is the picker users already recognise.
 *
 * The URI format matters. The old code sent:
 *
 *     geo:0,0?q=<lat>,<lon>(<name>)
 *
 * `geo:0,0` means "I have no coordinates — treat q as a search string". Google
 * Maps is lenient and parses the numbers back out of q, but Waze took the whole
 * thing (including the Google-specific "(name)" suffix) as free text, failed to
 * read it as a location, and navigated to a default city instead.
 *
 * We now put the real coordinates in the URI authority AND in q, with no
 * parenthesised label, so an app is correct whichever half it reads. The label
 * is what made q unparseable, and a correct pin matters more than a named one.
 *
 * iOS has no equivalent chooser, so callers fall back to an in-app sheet — see
 * hooks/useNavigateTo.tsx.
 */

export interface NavTarget {
  latitude?: number;
  longitude?: number;
  /** Used when no coordinates are stored — the app searches for this text. */
  address?: string;
  /**
   * Admin-provided Waze permalink. A LAST RESORT, below coordinates.
   *
   * It used to win over them, which meant it could only ever do one of two
   * things: agree with the coordinates and add nothing, or disagree and send
   * people somewhere else. Every one of these stored in Firestore is an opaque
   * waze.com/ul/<hash>, so nobody — not the app, not the admin console, not a
   * script — can tell which of the two it is. When a shul's pin is corrected
   * the link silently keeps pointing at the old spot, and only iOS users who
   * pick Waze are sent there.
   */
  wazeLink?: string;
  /**
   * The way there is on foot — a grave inside a cemetery. Honoured where the app
   * lets us ask for it (Google and Apple Maps on iOS, the web link); the Android
   * chooser hands over a bare point, and the person picks walking in the app they
   * choose.
   */
  walking?: boolean;
}

const hasCoords = (t: NavTarget): t is NavTarget & { latitude: number; longitude: number } =>
  typeof t.latitude === 'number' && typeof t.longitude === 'number';

/**
 * Best NavTarget available for a record that may not have its own precise
 * pin yet — most of what was imported from mdjv.org.il (58 businesses, most
 * of 15 synagogues, some cemeteries) has neither coordinates nor a real
 * address, only a generic regional one ("עמק הירדן") that turns "get
 * directions" into a search for the whole council instead of the actual
 * place. Falling back to the record's own area — already geocoded for
 * every one of a council's real settlements, or a plain city's one
 * isDefault area — gets a user to the right VILLAGE even before someone
 * pins the exact building. Falls back further to the record's own address
 * text, or nothing, if even the area is unknown.
 */
export function resolveNavTarget(
  record: { latitude?: number; longitude?: number; address?: string; areaId?: string; wazeLink?: string },
  areas: Area[],
): NavTarget {
  if (hasCoords(record)) {
    return { latitude: record.latitude, longitude: record.longitude, address: record.address, wazeLink: record.wazeLink };
  }
  const area = areas.find((a) => a.id === record.areaId);
  if (area) {
    return { latitude: area.latitude, longitude: area.longitude, address: record.address || area.name, wazeLink: record.wazeLink };
  }
  return { address: record.address, wazeLink: record.wazeLink };
}

/** Whether resolveNavTarget's result is actually usable — a real pin, a
 *  fallback area pin, an address to search, or a stored Waze link. */
export function hasNavTarget(t: NavTarget): boolean {
  return hasCoords(t) || !!t.address || !!t.wazeLink;
}

/** True when the platform can show its own "open with" chooser. */
export const HAS_NATIVE_CHOOSER = Platform.OS === 'android';

export function buildGeoUri(t: NavTarget): string {
  if (hasCoords(t)) {
    const ll = `${t.latitude},${t.longitude}`;
    return `geo:${ll}?q=${ll}`;
  }
  // No coordinates — here `geo:0,0` is correct: it genuinely IS a text search.
  // (The old bug was using that form to carry coordinates.)
  return `geo:0,0?q=${encodeURIComponent(t.address ?? '')}`;
}

/** Android: hand the OS a well-formed geo: URI and let it show the chooser. */
export async function openNativeChooser(t: NavTarget): Promise<void> {
  try {
    await Linking.openURL(buildGeoUri(t));
  } catch {
    // No geo: handler at all (rare) — fall back to Google Maps on the web.
    await Linking.openURL(webFallback(t)).catch(() => {});
  }
}

/** Google Maps web URL — works on any platform, app or browser. */
export function webFallback(t: NavTarget): string {
  return hasCoords(t)
    ? `https://www.google.com/maps/dir/?api=1&destination=${t.latitude},${t.longitude}${t.walking ? '&travelmode=walking' : ''}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.address ?? '')}`;
}

// ─── iOS fallback: explicit per-app links ────────────────────────────────────

export type NavAppId = 'waze' | 'google' | 'apple';

export interface NavApp {
  id: NavAppId;
  label: string;
  icon: string;
  color: string;
}

export const IOS_NAV_APPS: NavApp[] = [
  { id: 'apple',  get label() { return tr("מפות"); },        icon: 'compass',  color: '#0A84FF' },
  { id: 'waze',   label: 'Waze',        icon: 'navigate', color: '#33CCFF' },
  { id: 'google', label: 'Google Maps', icon: 'map',      color: '#34A853' },
];

function iosUrls(app: NavAppId, t: NavTarget): { primary: string; fallback: string } {
  if (!hasCoords(t)) {
    const q = encodeURIComponent(t.address ?? '');
    const search = {
      waze:   `waze://?q=${q}&navigate=yes`,
      google: `comgooglemaps://?q=${q}`,
      apple:  `maps://?q=${q}`,
    }[app];
    // With no coordinates a stored permalink genuinely beats a text search —
    // but only for Waze. This used to be returned whichever app was tapped, so
    // choosing Google Maps or Apple Maps opened Waze instead.
    const link = app === 'waze' ? t.wazeLink : undefined;
    return { primary: link ?? search, fallback: webFallback(t) };
  }
  const ll = `${t.latitude},${t.longitude}`;
  switch (app) {
    case 'waze':
      // Coordinates win. See NavTarget.wazeLink for why the permalink no longer
      // does — the pin we hold is checkable and the link is not.
      return {
        primary:  `waze://?ll=${ll}&navigate=yes`,
        fallback: `https://waze.com/ul?ll=${ll}&navigate=yes`,
      };
    case 'google':
      return {
        primary:  `comgooglemaps://?daddr=${ll}&directionsmode=${t.walking ? 'walking' : 'driving'}`,
        fallback: `https://www.google.com/maps/dir/?api=1&destination=${ll}${t.walking ? '&travelmode=walking' : ''}`,
      };
    case 'apple':
      return {
        primary:  `maps://?daddr=${ll}&dirflg=${t.walking ? 'w' : 'd'}`,
        fallback: `https://maps.apple.com/?daddr=${ll}&dirflg=${t.walking ? 'w' : 'd'}`,
      };
  }
}

/** Open one specific app (iOS sheet rows). Falls back to its web URL. */
export async function openInNavApp(app: NavAppId, t: NavTarget): Promise<void> {
  const { primary, fallback } = iosUrls(app, t);
  try {
    await Linking.openURL(primary);
  } catch {
    await Linking.openURL(fallback).catch(() => {});
  }
}
