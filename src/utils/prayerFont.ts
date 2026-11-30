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
