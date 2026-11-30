import { JewishCalendar } from 'kosher-zmanim';
import {
  AL_HANISSIM_OPENING, AL_HANISSIM_CHANUKAH, AL_HANISSIM_PURIM, YAALEH_VEYAVO_ROSH_CHODESH,
} from '../data/siddurEdot';

/** The days that add to Birkat HaMazon. */
export type Occasion = 'chanukah' | 'purim' | 'shushanPurim' | 'roshChodesh';

export const OCCASION_NAMES: Record<Occasion, string> = {
  chanukah: 'חנוכה', purim: 'פורים', shushanPurim: 'שושן פורים', roshChodesh: 'ראש חודש',
};

/**
 * The Hebrew day it is now, as a civil date to hand to the calendar: from
 * sunset on it is already the next day. `shkia` is today's sunset in minutes
 * from midnight; without it (zmanim not loaded) the civil day is used.
 */
export function halachicDay(now: Date, shkia?: number | null): Date {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (shkia != null && shkia > 0 && now.getHours() * 60 + now.getMinutes() >= shkia) {
    day.setDate(day.getDate() + 1);
  }
  return day;
}

export function birkatOccasions(day: Date): Occasion[] {
  const cal = new JewishCalendar(day);
  cal.setInIsrael(true);
  const index = cal.getYomTovIndex();
  const out: Occasion[] = [];
  if (cal.isRoshChodesh()) out.push('roshChodesh');
  if (index === JewishCalendar.CHANUKAH) out.push('chanukah');
  if (index === JewishCalendar.PURIM) out.push('purim');
  if (index === JewishCalendar.SHUSHAN_PURIM) out.push('shushanPurim');
  return out;
}

/** The additions go before these lines of the text (see siddurEdot). */
const AFTER_AL_HANISSIM_RUBRIC = '(בחנוכה ופורים';
const YAALEH_BEFORE = 'נַחֵם יְהֹוָה';

/**
 * Birkat HaMazon with the additions of the given occasions set in their places:
 * על הניסים after its rubric in the blessing of the land, יעלה ויבוא before
 * נחם. A text without those places (one the council supplied) is returned
 * unchanged.
 */
export function withAdditions(lines: string[], occasions: Occasion[]): string[] {
  const out = [...lines];
  const has = (o: Occasion) => occasions.includes(o);

  if (has('roshChodesh')) {
    const at = out.findIndex((l) => l.startsWith(YAALEH_BEFORE));
    if (at >= 0) out.splice(at, 0, ...YAALEH_VEYAVO_ROSH_CHODESH);
  }

  const purim = has('purim') || has('shushanPurim');
  if (has('chanukah') || purim) {
    const at = out.findIndex((l) => l.startsWith(AFTER_AL_HANISSIM_RUBRIC));
    if (at >= 0) {
      out.splice(
        at + 1, 0,
        AL_HANISSIM_OPENING,
        ...(has('chanukah') ? ['(לחנוכה:)', AL_HANISSIM_CHANUKAH] : []),
        ...(has('shushanPurim') ? ['(בט״ו באדר אומרים בערים המוקפות חומה, כגון ירושלים)'] : []),
        ...(purim ? ['(לפורים:)', AL_HANISSIM_PURIM] : []),
      );
    }
  }
  return out;
}
