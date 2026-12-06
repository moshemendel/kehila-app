import { JewishDate, HebrewDateFormatter } from 'kosher-zmanim';
import { currentLang } from '../i18n';
import { formatterFor } from '../i18n/jewishNames';
import { tr } from '../i18n/tr';

const fmt = new HebrewDateFormatter();
fmt.setHebrewFormat(true);

export interface AveilutDates {
  /** Hebrew date of the burial, e.g. "ד׳ סיוון תשפ״ו". */
  burialHebrew: string;
  /** Last morning of shiva (the 7th day, the burial day counting as the 1st). */
  shivaEnd: Date;
  /** Last morning of shloshim (the 30th day, counted the same way). */
  shloshimEnd: Date;
  /** The end of twelve months, for a parent. */
  twelveMonthEnd: Date;
  /** True when a thirteenth month falls inside that year, so the twelve months
   *  end a month before the date of the burial comes round again. */
  twelveMonthInLeapYear: boolean;
}

/** A Hebrew calendar date. `month` is kosher-zmanim's: 1 = Nisan … 6 = Elul,
 *  7 = Tishrei … 12 = Adar (Adar I in a leap year), 13 = Adar II. */
export interface HDate { year: number; month: number; day: number }

const MONTH_NAMES: Record<number, string> = {
  7: 'תשרי', 8: 'חשוון', 9: 'כסלו', 10: 'טבת', 11: 'שבט',
  1: 'ניסן', 2: 'אייר', 3: 'סיוון', 4: 'תמוז', 5: 'אב', 6: 'אלול',
};

/** The months of a Hebrew year, in the order the year runs from Tishrei. */
export function monthsOf(year: number): { value: number; name: string }[] {
  const leap = new JewishDate(year, 7, 1).isJewishLeapYear();
  if (currentLang() !== 'he') {
    const f = formatterFor(currentLang());
    const order = [7, 8, 9, 10, 11, ...(leap ? [12, 13] : [12]), 1, 2, 3, 4, 5, 6];
    return order.map((m) => ({ value: m, name: f.formatMonth(new JewishDate(year, m, 1)) }));
  }
  const adar = leap
    ? [{ value: 12, name: 'אדר א׳' }, { value: 13, name: 'אדר ב׳' }]
    : [{ value: 12, name: 'אדר' }];
  const n = (m: number) => ({ value: m, name: MONTH_NAMES[m] });
  return [n(7), n(8), n(9), n(10), n(11), ...adar, n(1), n(2), n(3), n(4), n(5), n(6)];
}

export function daysInMonth(year: number, month: number): number {
  return new JewishDate(year, month, 1).getDaysInJewishMonth();
}

/** "תשפ״ז" — the year without its thousands. */
export const hebrewYearLabel = (year: number) => (currentLang() === 'he' ? fmt.formatHebrewNumber(year % 1000) : String(year));
/** "י״ג" */
export const hebrewDayLabel = (day: number) => (currentLang() === 'he' ? fmt.formatHebrewNumber(day) : String(day));

export function monthName(year: number, month: number): string {
  return monthsOf(year).find((m) => m.value === month)?.name ?? '';
}

export function formatHDate(h: HDate): string {
  return `${hebrewDayLabel(h.day)} ${monthName(h.year, h.month)} ${hebrewYearLabel(h.year)}`;
}

export function dateToHDate(d: Date): HDate {
  const j = new JewishDate(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12));
  return { year: j.getJewishYear(), month: j.getJewishMonth(), day: j.getJewishDayOfMonth() };
}

export function hdateToDate(h: HDate): Date {
  const j = new JewishDate(h.year, h.month, Math.min(h.day, daysInMonth(h.year, h.month)));
  return new Date(j.getGregorianYear(), j.getGregorianMonth(), j.getGregorianDayOfMonth(), 12);
}

const atNoon = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);

/** The Hebrew date of something that happened on a civil date. The Hebrew day
 *  begins the evening before, so after sunset it is already the next one; the
 *  hours after midnight still belong to the civil date's own Hebrew day. */
export function civilToHDate(civil: Date, afterSunset: boolean): HDate {
  const d = atNoon(civil);
  if (afterSunset) d.setDate(d.getDate() + 1);
  return dateToHDate(d);
}

function addDays(d: Date, n: number): Date {
  const r = atNoon(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** kosher-zmanim's Gregorian month getter is 0-based, like JS Date. */
function toDate(j: JewishDate): Date {
  return new Date(j.getGregorianYear(), j.getGregorianMonth(), j.getGregorianDayOfMonth(), 12);
}

/** The same Hebrew day-and-month in `year`, with Adar and the 30th of a short
 *  month brought into line with how that year is built. `plainAdar` is the Adar
 *  of a leap year that stands for the Adar of a plain one: 12 or 13. */
function sameDayInYear(src: JewishDate, year: number, plainAdar = 13): Date {
  const probe = new JewishDate(year, 7, 1); // Tishrei — only to ask if `year` is a leap year
  const targetLeap = probe.isJewishLeapYear();
  const srcLeap = src.isJewishLeapYear();
  let month = src.getJewishMonth(); // 1 = Nisan … 12 = Adar (Adar I in a leap year), 13 = Adar II
  if (month === 12 || month === 13) {
    if (!targetLeap) month = 12;                 // one Adar
    else if (!srcLeap) month = plainAdar;        // the customs differ
    // Adar I stays Adar I, Adar II stays Adar II
  }
  let day = src.getJewishDayOfMonth();
  const target = new JewishDate(year, month, 1);
  day = Math.min(day, target.getDaysInJewishMonth());
  target.setJewishDayOfMonth(day);
  return toDate(target);
}

/** The same day of the month, `count` Hebrew months later. Both Adars of a leap
 *  year count; the 30th falls back to the 29th in a short month. */
function addMonths(from: HDate, count: number): HDate {
  let { year, month } = from;
  for (let i = 0; i < count; i++) {
    const months = monthsOf(year);
    const next = months[months.findIndex((m) => m.value === month) + 1];
    if (next) month = next.value;
    else { year += 1; month = 7; } // after Elul, Tishrei of the next year
  }
  return { year, month, day: Math.min(from.day, daysInMonth(year, month)) };
}

/** Shiva, shloshim and the twelve-month mark from the burial date. Yom Tov
 *  cuts the count short and an Adar year has its own rules — the screen says
 *  so and sends the user to their rabbi. */
export function computeAveilut(burial: Date): AveilutDates {
  const b = atNoon(burial);
  const j = new JewishDate(b);
  const twelveMonthEnd = hdateToDate(addMonths(dateToHDate(b), 12));
  return {
    burialHebrew: formatterFor(currentLang()).format(j),
    shivaEnd: addDays(b, 6),
    shloshimEnd: addDays(b, 29),
    twelveMonthEnd,
    twelveMonthInLeapYear: twelveMonthEnd < sameDayInYear(j, j.getJewishYear() + 1),
  };
}

export interface Yahrzeit {
  date: Date;
  hebrew: string;
  years: number;
  /** Set only when the customs give different dates: whose date this is. */
  custom?: string;
}

/** The next yahrzeit on or after `from` for someone who died on `death`. There
 *  are two when the customs part: a death in the Adar of a plain year is marked
 *  in a leap year in Adar I by some and in Adar II by others. */
export function nextYahrzeits(death: Date, from: Date = new Date()): Yahrzeit[] {
  const d = new JewishDate(atNoon(death));
  const today = atNoon(from);
  const next = (plainAdar: number): Yahrzeit => {
    // The first yahrzeit is a year after the death, never the day itself.
    let year = Math.max(new JewishDate(today).getJewishYear(), d.getJewishYear() + 1);
    let date = sameDayInYear(d, year, plainAdar);
    if (date < today) { year += 1; date = sameDayInYear(d, year, plainAdar); }
    return { date, hebrew: formatterFor(currentLang()).format(new JewishDate(date)), years: year - d.getJewishYear() };
  };
  const adarI = next(12);
  const adarII = next(13);
  if (adarI.date.getTime() === adarII.date.getTime()) return [adarII];
  return [
    { ...adarI, custom: tr('מנהג אשכנז (רמ״א)') },
    { ...adarII, custom: tr('מנהג הספרדים ועדות המזרח (שולחן ערוך)') },
  ].sort((a, b) => a.date.getTime() - b.date.getTime());
}
