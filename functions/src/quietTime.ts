/**
 * Whether it is Shabbat or Yom Tov in Israel, when a community message must not
 * go out. Jerusalem times with a margin on both sides: from 45 minutes before
 * sunset (candle lighting) until 50 minutes after it, which is later than tzeit
 * anywhere in the country.
 */
import { ComplexZmanimCalendar, GeoLocation, JewishCalendar } from 'kosher-zmanim';

const TZ = 'Asia/Jerusalem';

function sunsetMs(day: Date): number {
  const cal = new ComplexZmanimCalendar(new GeoLocation('Jerusalem', 31.778, 35.235, 0, TZ));
  cal.setDate(day);
  return cal.getSunset()!.toMillis();
}

/** Noon UTC of the civil date in Israel, `addDays` later. */
function israelDay(now: Date, addDays: number): Date {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + addDays, 12));
}

function isAssur(day: Date): boolean {
  // JewishCalendar reads the local date parts; noon UTC keeps them on the same day.
  const cal = new JewishCalendar(day);
  cal.setInIsrael(true);
  return cal.isAssurBemelacha();
}

export function isShabbatOrYomTov(now: Date = new Date()): boolean {
  const today = israelDay(now, 0);
  const sunset = sunsetMs(today);
  if (isAssur(today) && now.getTime() < sunset + 50 * 60_000) return true;
  return isAssur(israelDay(now, 1)) && now.getTime() >= sunset - 45 * 60_000;
}
