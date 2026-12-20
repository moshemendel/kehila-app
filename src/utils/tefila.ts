/**
 * What a weekday prayer says on a given day, and which Torah reading it has.
 * The texts are built by scripts/build-tefilot.mjs; a line or a section may
 * carry a condition: alternatives split by "|", each a list of terms split by
 * "&", "!" meaning not.
 */
import { JewishCalendar } from 'kosher-zmanim';
import { getJewishDayInfo } from './jewishCalendar';

export type Service = 'shacharit' | 'mincha' | 'arvit';
export type TefilaNusach = 'edot' | 'ashkenaz';

export type TefilaLine = string | [string, string];
export interface TefilaSection { title: string; w?: string; parts: (TefilaLine | { torah: true })[] }
/** A nusach's Kaddish, in pieces; a line "@kaddish <kind>" stands for one. */
export type Kaddish = Record<'core' | 'titkabal' | 'rabanan' | 'shalma' | 'oseh', string[]>;
const KADDISH: Record<string, (keyof Kaddish)[]> = {
  half: ['core'], full: ['core', 'titkabal', 'shalma', 'oseh'],
  yatom: ['core', 'shalma', 'oseh'], rabanan: ['core', 'rabanan', 'shalma', 'oseh'],
};
export function kaddishLines(line: string, kaddish: Kaddish | undefined): string[] {
  if (!line.startsWith('@kaddish ') || !kaddish) return [line];
  return KADDISH[line.slice(9)].flatMap((piece) => kaddish[piece]);
}

export interface Siddur {
  kaddish: Kaddish;
  sections: Record<string, TefilaSection>;
  services: Record<Service, string[]>;
}
export interface TorahData {
  from: string;
  to: string;
  readings: string[][];
  texts: Record<string, string[]>;
  days: Record<string, { s?: number; m?: number }>;
}

const calendar = (day: Date) => {
  const cal = new JewishCalendar(day);
  cal.setInIsrael(true);
  return cal;
};

const addDays = (day: Date, n: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate() + n, 12);

// kosher-zmanim counts Nisan as 1.
const NISAN = 1, IYAR = 2, SIVAN = 3, AV = 5, ELUL = 6, TISHREI = 7, CHESHVAN = 8, SHEVAT = 11, ADAR = 12, ADAR_II = 13;

/** Days on which no supplications are said (the common custom in Israel). */
function noTachanunDay(day: Date): boolean {
  const cal = calendar(day);
  const m = cal.getJewishMonth();
  const d = cal.getJewishDayOfMonth();
  const i = cal.getYomTovIndex();
  return cal.getDayOfWeek() === 7
    || cal.isRoshChodesh()
    || i === JewishCalendar.CHANUKAH
    || m === NISAN
    || (m === IYAR && (d === 14 || d === 18))
    || (m === SIVAN && d <= 12)
    || (m === AV && (d === 9 || d === 15))
    || (m === ELUL && d === 29)
    || (m === TISHREI && d >= 9)
    || (m === TISHREI && d <= 2)
    || (m === SHEVAT && d === 15)
    || ((m === ADAR || m === ADAR_II) && (d === 14 || d === 15));
}

/** Mincha also leaves them out on the eve of such a day, but for three. */
function noTachanunAtMincha(day: Date): boolean {
  if (noTachanunDay(day) || day.getDay() === 5) return true;
  const next = calendar(addDays(day, 1));
  const m = next.getJewishMonth();
  const d = next.getJewishDayOfMonth();
  const saidAnyway = (m === TISHREI && d === 9) || (m === IYAR && d === 14);
  return !saidAnyway && next.getDayOfWeek() !== 7 && noTachanunDay(addDays(day, 1));
}

/** The conditions that hold for this prayer on this Hebrew day. For Arvit the
 *  day is the one that begins that evening. */
export function tefilaConditions(day: Date, service: Service): Set<string> {
  const cal = calendar(day);
  const m = cal.getJewishMonth();
  const d = cal.getJewishDayOfMonth();
  const i = cal.getYomTovIndex();
  const dow = day.getDay(); // 0 = Sunday
  const out = new Set<string>([`dow${dow}`, service]);
  const add = (...c: string[]) => c.forEach((x) => out.add(x));

  const rc = cal.isRoshChodesh();
  if (rc) add('roshChodesh', 'yaale', 'hallel');
  if (i === JewishCalendar.CHOL_HAMOED_PESACH) add('cholHamoed', 'pesach', 'yaale', 'hallel');
  if (i === JewishCalendar.CHOL_HAMOED_SUCCOS || i === JewishCalendar.HOSHANA_RABBA) {
    add('cholHamoed', 'sukkot', 'yaale', 'hallel', 'hallelFull');
  }
  if (i === JewishCalendar.CHANUKAH) add('chanukah', 'hanisim', 'hallel', 'hallelFull');
  if (i === JewishCalendar.PURIM) add('purim', 'hanisim');

  if (i === JewishCalendar.FAST_OF_GEDALYAH) add('fast', 'gedalia');
  if (i === JewishCalendar.TENTH_OF_TEVES) add('fast', 'tevet');
  if (i === JewishCalendar.FAST_OF_ESTHER) add('fast', 'esther');
  if (i === JewishCalendar.SEVENTEEN_OF_TAMMUZ) add('fast', 'tammuz');
  if (i === JewishCalendar.TISHA_BEAV) add('av9');
  if (m === TISHREI && d <= 10) add('aseret');
  if (m === TISHREI && d === 11) add('afterYomKippur');

  // Rain is mentioned from Shemini Atzeret, and asked for from 7 Cheshvan,
  // both until Pesach.
  const beforePesach = m >= CHESHVAN || (m === NISAN && d < 15);
  if (beforePesach || (m === TISHREI && d >= 22)) add('geshem');
  if (beforePesach && !(m === CHESHVAN && d < 7)) add('tal');

  if (m === ELUL || (m === TISHREI && d <= 21)) add('ledavid');
  if (dow === 6 && service === 'arvit') add('motzash');
  // Saturday night's Arvit belongs to Sunday.
  if (dow === 0 && service === 'arvit') add('motzash');
  if (dow === 1 || dow === 4) add('monThu');

  const noTachanun = service === 'mincha' ? noTachanunAtMincha(day) : noTachanunDay(day);
  add(service !== 'arvit' && !noTachanun ? 'tachanun' : 'noTachanun');
  return out;
}

export function holds(w: string | undefined, on: Set<string>): boolean {
  if (!w) return true;
  return w.split('|').some((all) =>
    all.split('&').every((t) => (t.startsWith('!') ? !on.has(t.slice(1)) : on.has(t))));
}

/** Conditions that mark an addition worth pointing out to the reader. */
const SPECIAL = new Set([
  'roshChodesh', 'yaale', 'pesach', 'sukkot', 'chanukah', 'purim', 'hanisim', 'fast', 'gedalia',
  'tevet', 'esther', 'tammuz', 'av9', 'aseret', 'monThu', 'motzash', 'afterYomKippur',
]);
export const isAddition = (w: string | undefined, on: Set<string>) =>
  !!w && w.split('|').some((all) => holds(all, on) && all.split('&').some((t) => SPECIAL.has(t) && on.has(t)));

export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The reading at this prayer, if it has one: its verses, one list per oleh. */
export function torahReading(
  data: TorahData, day: Date, service: Service,
): { ref: string; verses: string[] }[] | null {
  if (service === 'arvit') return null;
  const id = data.days[dateKey(day)]?.[service === 'mincha' ? 'm' : 's'];
  if (id === undefined) return null;
  return data.readings[id].map((ref) => ({ ref, verses: data.texts[ref] }));
}

/** The names of what makes the day special, for the note above the prayer. */
export function tefilaDayNames(day: Date, on: Set<string>): string[] {
  const info = getJewishDayInfo(day);
  const names = [info.roshChodesh, info.yomTov].filter(Boolean);
  if (on.has('aseret') && !names.length) names.push('עשרת ימי תשובה');
  return names;
}

/** A festival day on which the weekday prayers are not said. */
export const isYomTov = (day: Date) => calendar(day).isYomTovAssurBemelacha();

/** The whole siddur of one nusach, for browsing. */
export type LibrarySection = { title: string; lines: string[] };
/** A part that is not a copy of its own: its lines are those of the Amidah. */
export type LibraryRef = { title: string; ref: string[]; service?: Service; skip?: string[] };
export type SiddurLibrary = {
  /** "flow": said from start to end, so it opens on its text. */
  groups: { title: string; flow?: boolean; sections: (LibrarySection | LibraryRef)[] }[];
  /** Yemen's Amidah, which has no text sorted by day. */
  amidah?: LibrarySection[];
  /** Yemen's Kaddish; the others' is in the day's file. */
  kaddish?: Kaddish;
};
export type LibraryNusach = TefilaNusach | 'teiman';
