import { JewishCalendar } from 'kosher-zmanim';
import { tr } from '../i18n/tr';

/** How many days ahead of the first candle the home card appears. */
const LEAD_DAYS = 7;

export interface HanukkahStatus {
  /** The candle lit on this civil date's evening (1–8), or null if none is. */
  tonight: number | null;
  /** Days until the first candle; 0 once the festival has begun. */
  daysToFirst: number;
}

function dayOfHanukkah(date: Date, add: number): number {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + add, 12);
  const cal = new JewishCalendar(d);
  cal.setInIsrael(true);
  const n = cal.getDayOfChanukah();
  return n > 0 ? n : 0;
}

/**
 * Where `date` stands in relation to Hanukkah, or null when it is neither
 * during the festival nor within a week of it. A candle belongs to the evening
 * BEFORE its day, so tonight's candle is tomorrow's day of Hanukkah — on Friday
 * too, when it is lit before sunset. The eighth day itself still counts, with
 * no candle left to light — but only until it ends: pass `afterNightfall` and
 * the eighth day is over once the stars are out.
 */
export function hanukkahStatus(
  date: Date = new Date(), afterNightfall = false, leadDays = LEAD_DAYS,
): HanukkahStatus | null {
  if (afterNightfall && dayOfHanukkah(date, 0) === 8) return null;
  const tonight = dayOfHanukkah(date, 1) || null;
  if ((tonight && tonight > 1) || dayOfHanukkah(date, 0)) return { tonight, daysToFirst: 0 };
  for (let d = 0; d <= leadDays; d++) {
    if (dayOfHanukkah(date, d + 1) === 1) return { tonight: d === 0 ? 1 : null, daysToFirst: d };
  }
  return null;
}

const ORDINALS = ['נר ראשון', 'נר שני', 'נר שלישי', 'נר רביעי', 'נר חמישי', 'נר שישי', 'נר שביעי', 'נר שמיני'];

export function hanukkahHeadline({ tonight, daysToFirst }: HanukkahStatus): string {
  if (tonight) return tr("הערב מדליקים {{p0}}", { p0: tr(ORDINALS[tonight - 1]) });
  if (daysToFirst === 1) return tr("מחר בערב: נר ראשון");
  if (daysToFirst === 2) return tr("נר ראשון בעוד יומיים");
  if (daysToFirst > 1) return tr("נר ראשון בעוד {{daysToFirst}} ימים", { daysToFirst });
  return tr("זאת חנוכה");
}

/** What changes when tonight's lighting meets Shabbat; null on other evenings. */
export function hanukkahShabbatNote(date: Date, { tonight }: HanukkahStatus): string | null {
  if (!tonight) return null;
  if (date.getDay() === 5) return tr("ערב שבת: מדליקים נרות חנוכה לפני נרות שבת, בנרות שידלקו לפחות חצי שעה אחר צאת הכוכבים.");
  if (date.getDay() === 6) return tr("מוצאי שבת: מדליקים לאחר צאת השבת. סדר ההבדלה וההדלקה — לפי המנהג.");
  return null;
}
