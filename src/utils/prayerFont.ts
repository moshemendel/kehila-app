import { Platform } from 'react-native';
import { useFonts } from 'expo-font';

/**
 * The typeface of the prayer and study texts: Frank Ruhl Libre, a siddur-style
 * face that places vowel points properly (SIL Open Font License, see
 * assets/fonts/OFL.txt). The file is the 400 weight cut from the variable font
 * published at github.com/google/fonts. Rubrics and the rest of the app keep
 * the system font.
 */
const FAMILY = 'FrankRuhlLibre';

/** A style to lay over a text style; empty until the font has loaded, so the
 *  text shows in the system font meanwhile. */
export function usePrayerFont(): { fontFamily?: string } {
  const [loaded] = useFonts({ [FAMILY]: require('../../assets/fonts/FrankRuhlLibre-Regular.ttf') });
  return loaded ? { fontFamily: FAMILY } : {};
}

/** Cantillation marks — including the mark some siddurim set over a vocal
 *  sheva (U+0592). Frank Ruhl Libre has no glyphs for them, so the system
 *  draws each from another font and the word comes apart. */
const TAAMIM = /[\u0591-\u05AF]/;

/** The device's Hebrew serif, which has the marks (as in the Tanach reader). */
export const TAAMIM_FONT: { fontFamily?: string } = Platform.select({ android: { fontFamily: 'serif' }, default: {} });

/** The face for one paragraph: the prayer font, unless the paragraph carries
 *  cantillation marks the prayer font cannot draw. */
export function fontFor(text: string, prayerFont: { fontFamily?: string }): { fontFamily?: string } {
  return TAAMIM.test(text) ? TAAMIM_FONT : prayerFont;
}
