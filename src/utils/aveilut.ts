import { JewishDate, HebrewDateFormatter } from 'kosher-zmanim';

const fmt = new HebrewDateFormatter();
fmt.setHebrewFormat(true);

export interface AveilutDates {
  /** Hebrew date of the burial, e.g. "ד׳ סיוון תשפ״ו". */
  burialHebrew: string;
  /** Last morning of shiva (the 7th day, the burial day counting as the 1st). */
  shivaEnd: Date;
  /** Last morning of shloshim (the 30th day, counted the same way). */
  shloshimEnd: Date;
  /** The twelve-month mark — the Hebrew date a year on, for a parent. */
  twelveMonthEnd: Date;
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
export const hebrewYearLabel = (year: number) => fmt.formatHebrewNumber(year % 1000);
/** "י״ג" */
export const hebrewDayLabel = (day: number) => fmt.formatHebrewNumber(day);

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
 *  month brought into line with how that year is built. */
function sameDayInYear(src: JewishDate, year: number): Date {
  const probe = new JewishDate(year, 7, 1); // Tishrei — only to ask if `year` is a leap year
  const targetLeap = probe.isJewishLeapYear();
  const srcLeap = src.isJewishLeapYear();
  let month = src.getJewishMonth(); // 1 = Nisan … 12 = Adar (Adar I in a leap year), 13 = Adar II
  if (month === 12 || month === 13) {
    if (!targetLeap) month = 12;                 // one Adar
    else if (!srcLeap) month = 13;               // a plain Adar goes to Adar II
    // Adar I stays Adar I, Adar II stays Adar II
  }
  let day = src.getJewishDayOfMonth();
  const target = new JewishDate(year, month, 1);
  day = Math.min(day, target.getDaysInJewishMonth());
  target.setJewishDayOfMonth(day);
  return toDate(target);
}

/** Shiva, shloshim and the twelve-month mark from the burial date. Yom Tov
 *  cuts the count short and an Adar year has its own rules — the screen says
 *  so and sends the user to their rabbi. */
export function computeAveilut(burial: Date): AveilutDates {
  const b = atNoon(burial);
  const j = new JewishDate(b);
  return {
    burialHebrew: fmt.format(j),
    shivaEnd: addDays(b, 6),
    shloshimEnd: addDays(b, 29),
    twelveMonthEnd: sameDayInYear(j, j.getJewishYear() + 1),
  };
}

/** The next yahrzeit on or after `from` for someone who died on `death`. */
export function nextYahrzeit(death: Date, from: Date = new Date()): { date: Date; hebrew: string; years: number } {
  const d = new JewishDate(atNoon(death));
  const today = atNoon(from);
  let year = new JewishDate(today).getJewishYear();
  let date = sameDayInYear(d, year);
  if (date < today) { year += 1; date = sameDayInYear(d, year); }
  return {
    date,
    hebrew: fmt.format(new JewishDate(date)),
    years: year - d.getJewishYear(),
  };
}
