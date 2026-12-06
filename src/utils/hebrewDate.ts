import { JewishDate } from 'kosher-zmanim';
import { currentLang } from '../i18n';
import { formatterFor } from '../i18n/jewishNames';

/**
 * Returns the full Hebrew date string: "ד׳ סיוון תשפ״ו" in Hebrew, and in the
 * other languages the day, the month as that community spells it, and the year
 * ("4 Sivan 5786", "4 Hechvan 5787", "4 Jeshván 5787").
 */
export function formatHebrewDate(date: Date): string {
  return formatterFor(currentLang()).format(new JewishDate(date));
}
