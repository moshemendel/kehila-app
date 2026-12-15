import { JewishCalendar } from 'kosher-zmanim';

/** The two days of a Yom Tov that opening hours can be set for. */
export type HolidayDay = 'erevChag' | 'motzeiChag';

/** Does Yom Tov (the days with work forbidden, not Chol Hamoed) fall on this date? */
function isYomTov(date: Date, inIsrael: boolean): boolean {
  const jc = new JewishCalendar(date);
  jc.setInIsrael(inIsrael);
  return jc.isYomTovAssurBemelacha();
}

/**
 * Whether `date` is the day before a Yom Tov ('erevChag'), or the last day of one
 * ('motzeiChag', the evening when it ends), else null. The first day of a
 * two-day Yom Tov is neither: its evening is still Yom Tov.
 */
export function holidayDay(date: Date, inIsrael = true): HolidayDay | null {
  const tomorrow = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  const tomorrowYT = isYomTov(tomorrow, inIsrael);
  if (tomorrowYT && !isYomTov(date, inIsrael)) return 'erevChag';
  if (!tomorrowYT && isYomTov(date, inIsrael)) return 'motzeiChag';
  return null;
}

export const HOLIDAY_DAY_LABEL: Record<HolidayDay, string> = {
  erevChag: 'ערב יו"ט',
  motzeiChag: 'מוצאי יו"ט',
};
