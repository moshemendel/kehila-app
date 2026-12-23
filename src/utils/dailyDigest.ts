import { calcZmanim, minToStr, type ZmanimSettings } from './zmanim';
import { formatHebrewDate } from './hebrewDate';
import { getJewishDayInfo, getUpcomingFast } from './jewishCalendar';
import { hanukkahHeadline, hanukkahStatus } from './hanukkah';
import { holidayDay } from './yomtov';
import i18n, { dateLocale } from '../i18n';
import { tr } from '../i18n/tr';

export interface DigestPlace { latitude: number; longitude: number; timezone?: string }

/**
 * What the daily notification says about `date`: its Hebrew date, and the facts
 * that belong to that day alone. Everything is computed on the phone, so it can
 * be queued days ahead and still be right.
 */
export function dailyDigest(
  date: Date, place: DigestPlace, settings: ZmanimSettings,
): { title: string; body: string } {
  const weekday = date.toLocaleDateString(dateLocale(), { weekday: 'long' });
  const title = `${weekday}, ${formatHebrewDate(date)}`;

  const day = getJewishDayInfo(date);
  const z = calcZmanim(date, place.latitude, place.longitude, settings, place.timezone || 'Asia/Jerusalem');
  const parts: string[] = [];

  // Hanukkah has its own wording (tonight's candle); the calendar's name for
  // the same day would only repeat it.
  const hanukkah = hanukkahStatus(date, false, 0);
  if (hanukkah) parts.push(hanukkahHeadline(hanukkah));
  else if (day.yomTov) parts.push(day.yomTov);
  if (day.roshChodesh) parts.push(day.roshChodesh);

  // Erev Yom Kippur already names tomorrow.
  const fast = holidayDay(date) === 'erevChag' ? null : getUpcomingFast(date, 1);
  if (fast?.daysAhead === 1 && fast.name) parts.push(tr('מחר: {{p0}}', { p0: fast.name }));

  if (date.getDay() === 5 && day.parasha) parts.push(tr('פרשת השבוע') + ': ' + day.parasha);
  if ((date.getDay() === 5 || holidayDay(date) === 'erevChag') && z.candleLighting > 0) {
    // Rounded down, as everywhere in the app: never later than the real time.
    parts.push(`${tr('הדלקת נרות')}: ${minToStr(z.candleLighting, false, 'down')}`);
  }

  // The deadline by the method these zmanim follow.
  const mga = settings.primaryMethod === 'mga';
  const shma = mga ? z.sofZmanShmaMga : z.sofZmanShma;
  if (shma > 0) parts.push(`${i18n.t(mga ? 'zman.sofZmanShmaMga' : 'zman.sofZmanShma')}: ${minToStr(shma)}`);

  if (day.omer) parts.push(day.omer);

  return { title, body: parts.join(' · ') };
}
