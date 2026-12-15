import { Charge, ChargeKind, CommunityMember, PaidMethod } from '../types';import { getJewishDayInfo } from './jewishCalendar';

/** Hebrew; the member's side passes these through tr(). */
export const CHARGE_KINDS: Record<ChargeKind, string> = {
  aliyah: 'עליה', neder: 'נדר', dues: 'דמי חבר', other: 'אחר',
};

/** Hebrew; the member's side passes these through tr(). */
export const PAID_METHODS: Record<PaidMethod, string> = {
  bit: 'ביט', paybox: 'פייבוקס', transfer: 'העברה בנקאית', nedarim: 'נדרים פלוס', grow: 'GROW (משולם)', cash: 'מזומן', other: 'אחר',
};

/** What a member may report on their own; an aliyah is the gabbai's to record. */
export const SELF_KINDS: ChargeKind[] = ['neder', 'dues', 'other'];

/** The member made this record themselves, to say they paid or donated. */
export const isSelfReported = (c: Charge) => !!c.memberUid && c.createdBy === c.memberUid;

export const shekels =(agorot: number) =>
  `₪${(agorot / 100).toLocaleString('he-IL', { maximumFractionDigits: 2 })}`;

export const chargesTotal = (list: Charge[]) => list.reduce((sum, c) => sum + c.amountAgorot, 0);

/** Still owed, or claimed paid and not yet confirmed. */
export const isOutstanding = (c: Charge) => c.status === 'open' || c.status === 'reported';

export const chargeDate = (date: string) => date.split('-').reverse().join('.');

export const toDateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Noon, so that adding days never slips across a clock change. */
const atNoon = (date: string) => new Date(`${date}T12:00:00`);

/** The Shabbat whose week a date falls in: that day or the next Saturday. */
export function shabbatOf(date: string): string {
  const d = atNoon(date);
  d.setDate(d.getDate() + (6 - d.getDay()));
  return toDateKey(d);
}

/** Today if it is Shabbat, else the one just gone. */
export function lastShabbat(today: Date = new Date()): string {
  const d = atNoon(toDateKey(today));
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7));
  return toDateKey(d);
}

/** The parasha of that week, or the Shabbat's date where a festival takes its place. */
export function parashaLabel(date: string): string {
  const shabbat = shabbatOf(date);
  return getJewishDayInfo(atNoon(shabbat)).parasha || `שבת ${chargeDate(shabbat)}`;
}

const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');

/** Someone on the list already carries this name. */
export const nameTaken = (members: CommunityMember[], name: string, exceptId?: string | null) =>
  members.some((m) => m.id !== exceptId && cleanName(m.displayName) === cleanName(name));
