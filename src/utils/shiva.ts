import { PrayerKind, ShivaHouse, Synagogue } from '../types';
import { civilDateKey } from './prayerUtils';
import { tr } from '../i18n/tr';

export const SHIVA_ID_PREFIX = 'shiva:';

/**
 * The minyanim held in the house on `date`. On Shabbat only the maariv that
 * follows it is held there, and on Friday there is none: the mourner is in shul.
 */
export function shivaMinyanimOn(house: ShivaHouse, date: Date): { prayer: PrayerKind; time: string }[] {
  if (!house.dates.includes(civilDateKey(date))) return [];
  const dow = date.getDay();
  return house.times.filter((t) => (dow === 6 ? t.prayer === 'maariv' : !(dow === 5 && t.prayer === 'maariv')));
}

export const shivaTitle = (house: ShivaHouse): string =>
  tr("בית אבלים · משפחת {{name}}", { name: house.familyName });

/** The house in the shape the minyan lists draw: a place with a name and address. */
export function shivaAsPlace(house: ShivaHouse): Synagogue {
  return {
    id: SHIVA_ID_PREFIX + house.id,
    cityId: house.cityId,
    name: shivaTitle(house),
    address: { he: house.address },
    latitude: house.latitude,
    longitude: house.longitude,
    nusach: house.nusach ? [house.nusach] : [],
  } as unknown as Synagogue;
}
