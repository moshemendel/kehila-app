import { CancelledMinyan, PrayerKind, PrayerTimes, PrayerTimeSlot, ScheduleException, SeasonTiming, ShabbatSchedule, WeeklySchedule, ZmanimAnchor } from '../types';
import { ZmanimResult } from './zmanim';
import i18n from '../i18n';
import { tr } from '../i18n/tr';

const ANCHOR_SHORT: Record<string, string> = {
  get netz() { return tr("הנץ"); },
  get shkia() { return tr("שקיעה"); },
  get chatzot() { return tr("חצות"); },
  get plagHamincha() { return tr("פלג"); },
  get plagHaminchaMga() { return tr("פלג מג\"א"); },
  get plagHaminchaBeforeTzet() { return tr("פלג א\"ח"); },
  get minchaGedola() { return tr("מנחה גד׳"); },
  get minchaKetana() { return tr("מנחה קט׳"); },
  get tzeit() { return tr("צאת הכוכבים"); },
};

// The only anchor whose ZmanimAnchor key doesn't match its ZmanimResult field
// name 1:1 (the rest are indexed directly) — tzetHakochavim is already the
// user's configured tzeit (per their preset's tzetMethod/tzetMinutes).
const ZMANIM_FIELD: Partial<Record<ZmanimAnchor, keyof ZmanimResult>> = {
  tzeit: 'tzetHakochavim',
};

/** Formula string for an anchor-relative time, e.g. "שקיעה +30" or "פלג -5ז׳". */
export function formatAnchorFormula(anchor: ZmanimAnchor, offsetMin = 0, proportional = false): string {
  const base = ANCHOR_SHORT[anchor] ?? anchor;
  const minSuffix = proportional ? tr("ז׳") : '׳';
  if (offsetMin === 0) return base;
  return offsetMin > 0 ? `${base} +${offsetMin}${minSuffix}` : `${base} ${offsetMin}${minSuffix}`;
}

// Full names, with the definite article where Hebrew takes one, for reading
// inside a sentence: "20 דקות לפני השקיעה".
const ANCHOR_PHRASE: Record<ZmanimAnchor, string> = {
  get netz() { return tr("הנץ החמה"); },
  get shkia() { return tr("השקיעה"); },
  get chatzot() { return tr("חצות"); },
  get plagHamincha() { return tr("פלג המנחה"); },
  get plagHaminchaMga() { return tr("פלג המנחה (מג\"א)"); },
  get plagHaminchaBeforeTzet() { return tr("פלג המנחה (אור החיים)"); },
  get minchaGedola() { return tr("מנחה גדולה"); },
  get minchaKetana() { return tr("מנחה קטנה"); },
  get tzeit() { return tr("צאת הכוכבים"); },
};

/**
 * Anchor rule spelled out, e.g. "20 דקות לפני השקיעה" / "בשקיעה".
 *
 * For a recurring schedule, where a resolved clock time would be wrong: the
 * anchor moves every day, so "18:00" read off today's sunset is a minute or
 * two off by tomorrow and further off across the week.
 */
export function describeAnchor(anchor: ZmanimAnchor, offsetMin = 0, proportional = false): string {
  const target = ANCHOR_PHRASE[anchor] ?? anchor;
  // ב absorbs the article: "בשקיעה", not "בהשקיעה". (הנץ keeps its ה — it is
  // part of the word, not the article.)
  if (offsetMin === 0) return anchor === 'shkia' ? tr("בשקיעה") : tr("ב{{target}}", { target });
  const n = Math.abs(offsetMin);
  const amount = n === 1
    ? (proportional ? tr("דקה זמנית אחת") : tr("דקה אחת"))
    : `${n} ${proportional ? tr("דקות זמניות") : tr("דקות")}`;
  return `${amount} ${offsetMin < 0 ? tr("לפני") : tr("אחרי")} ${target}`;
}

/** A recurring slot as the rule it follows: the clock time for a fixed slot,
 *  the spelled-out anchor ("20 דקות לפני השקיעה") for an anchored one. */
export function slotRuleLabel(slot: PrayerTimeSlot): string {
  if (slot.winter) return `${timingRuleLabel(slot)} (${SEASON_LABEL.summer}) · ${timingRuleLabel(slot.winter)} (${SEASON_LABEL.winter})`;
  return timingRuleLabel(slot);
}

function timingRuleLabel(t: Pick<SeasonTiming, 'time' | 'anchor' | 'offsetMin' | 'proportional'>): string {
  if (t.anchor) return describeAnchor(t.anchor, t.offsetMin ?? 0, t.proportional);
  return t.time || '—';
}

// Returns the current local time.
// Target users are in Israel so the device clock equals Israel time.
// toLocaleString({ timeZone }) is unreliable in React Native / Hermes.
export function israelNow(): Date {
  return new Date();
}

/** Last Sunday of a month (month is 0-based), at local midnight. */
function lastSundayOf(year: number, month: number): Date {
  const d = new Date(year, month + 1, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

/**
 * Whether Israel is on summer time (שעון קיץ) on `date`.
 *
 * Computed from the statutory rule — from the Friday before the last Sunday of
 * March until the last Sunday of October — rather than read off the device
 * clock's UTC offset, which is wrong for anyone abroad and unreliable on
 * Hermes (see israelNow). The end Sunday counts as winter: the clocks go back
 * at 02:00, so nearly all of it is.
 */
export function isSummerTime(date: Date = israelNow()): boolean {
  const y = date.getFullYear();
  const start = lastSundayOf(y, 2);
  start.setDate(start.getDate() - 2);
  const end = lastSundayOf(y, 9);
  const day = new Date(y, date.getMonth(), date.getDate());
  return day >= start && day < end;
}

/** Whether a slot runs on `date`'s side of the clock change. No `season` = always. */
export function slotRunsInSeason(slot: Pick<PrayerTimeSlot, 'season' | 'winter'>, date: Date = israelNow()): boolean {
  // An entry with its own winter timing runs all year; activeTiming picks which.
  return !!slot.winter || !slot.season || (slot.season === 'summer') === isSummerTime(date);
}

/** The timing in force on `date`: the entry itself, or — on the winter clock, for
 *  an entry with its own `winter` timing — the entry with that timing applied. */
export function activeTiming<T extends { time: string; winter?: SeasonTiming }>(item: T, date: Date = israelNow()): T {
  const w = item.winter;
  if (!w || isSummerTime(date)) return item;
  return { ...item, time: w.time, endTime: w.endTime, anchor: w.anchor, offsetMin: w.offsetMin, proportional: w.proportional } as T;
}

export const SEASON_LABEL = { get summer() { return tr("שעון קיץ"); }, get winter() { return tr("שעון חורף"); } } as const;

// 1=Sunday, 2=Monday, ..., 6=Friday, 7=Saturday
export function todayDayNumber(): number {
  const day = israelNow().getDay(); // 0=Sun, 6=Sat
  return day === 6 ? 7 : day + 1;
}

/**
 * Resolves a PrayerTimeSlot to a display time string ("HH:MM").
 * - Fixed slots: returns slot.time as-is.
 * - Relative slots (anchor set): computes time from zmanim + offsetMin.
 *   Returns '' if zmanim not yet available.
 */
export function resolveSlotTime(
  slot: Pick<PrayerTimeSlot, 'time' | 'anchor' | 'offsetMin' | 'proportional' | 'winter'>,
  zmanim?: ZmanimResult | null,
  date?: Date,
): string {
  slot = activeTiming(slot, date);
  if (!slot.anchor) return slot.time;
  if (!zmanim) return '';
  const field = ZMANIM_FIELD[slot.anchor] ?? (slot.anchor as unknown as keyof ZmanimResult);
  const base = zmanim[field] as number;
  if (base < 0) return '';
  // Proportional (halachic) minutes: 1 daka zmanit = sha'ah zmanit / 60
  const factor = slot.proportional ? (zmanim.shaahZmanitGra / 60) : 1;
  const totalMin = base + (slot.offsetMin ?? 0) * factor;
  return minutesToDisplay(Math.max(0, Math.round(totalMin)));
}

// weeklySchedule is typed as required on Synagogue, but that promise is only
// as good as whatever wrote the document — a synagogue imported from a
// source that never gave structured prayer times (see the mdjv.org.il
// import), or one created and not yet filled in by its gabbai, legitimately
// has none. Crashed the home screen's "next minyan" card, PrayerTimesCard
// and SynagogueDetailScreen on exactly that: `weeklySchedule.shacharit`
// with no weeklySchedule at all threw "Cannot read property 'shacharit' of
// undefined" for every one of the 14 just-imported Emek HaYarden shuls.
export function getTodaySchedule(
  weeklySchedule: WeeklySchedule | undefined,
  shabbatSchedule?: ShabbatSchedule,
  zmanim?: ZmanimResult | null,
  exceptions?: ScheduleException[],
): PrayerTimes | null {
  const dayNum = todayDayNumber();
  const today = israelNow();

  if (dayNum === 7) return shabbatTimes(shabbatSchedule, zmanim, today, exceptions);

  return weekdaySchedule(weeklySchedule, dayNum, zmanim, today, shabbatSchedule, exceptions);
}

/** Whether a weekly-board slot is held on `date`: a dated (temporary) slot by its
 *  dates, any other by its weekdays (`dayNum`, 1=Sunday). */
export function slotRunsOnDay(slot: Pick<PrayerTimeSlot, 'days' | 'dates'>, dayNum: number, date: Date): boolean {
  return slot.dates?.length ? slot.dates.includes(civilDateKey(date)) : (slot.days ?? []).includes(dayNum);
}

/** The weekly board without its temporary (dated) minyanim. */
export function withoutDatedSlots(weekly: WeeklySchedule | undefined): WeeklySchedule | undefined {
  if (!weekly) return weekly;
  const weeklyOnly = (slots?: PrayerTimeSlot[]) => slots?.filter((s) => !s.dates?.length);
  return {
    ...weekly,
    shacharit: weeklyOnly(weekly.shacharit) ?? [],
    mincha: weeklyOnly(weekly.mincha) ?? [],
    maariv: weeklyOnly(weekly.maariv) ?? [],
  };
}

/** "YYYY-MM-DD" of `date`'s civil day (israelNow() already carries Israel's clock). */
export function civilDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Exceptions in force on `date`. ISO date strings compare correctly as text. */
export function exceptionsOn(exceptions: ScheduleException[] | undefined, date: Date): ScheduleException[] {
  if (!exceptions?.length) return [];
  const key = civilDateKey(date);
  return exceptions.filter((e) => e.from <= key && key <= (e.to || e.from));
}

/**
 * Splits one prayer's resolved slots into running and cancelled. A time-less
 * exception cancels the whole prayer; one with a time cancels only that minyan.
 * `time` is matched against both the resolved time and the slot's own fixed
 * time, so an anchored minyan still matches what the gabbai saw when picking it.
 */
/** Stable identity of a slot's rule — fixed time or anchor+offset. Slots have no ids. */
export function slotKeyOf(slot: PrayerTimeSlot): string {
  return slot.anchor
    ? `${slot.anchor}|${slot.offsetMin ?? 0}|${slot.proportional ? 'p' : ''}`
    : slot.time;
}

export function findCancellation(
  prayer: PrayerKind,
  slot: PrayerTimeSlot,
  time: string,
  active: ScheduleException[],
): ScheduleException | undefined {
  return active.find((e) => {
    if (e.prayer !== prayer) return false;
    if (e.slotKey) return e.slotKey === slotKeyOf(slot);
    return !e.time || e.time === time || e.time === slot.time;
  });
}

/**
 * Applies the gabbai's merge setting on a sunrise (netz) minyan: another minyan
 * of the same prayer within `mergeNearby.withinMin` of it is the same gathering,
 * so only one of the two is listed — the netz one or the other, as `keep` says.
 * Only a slot that carries `mergeNearby` ever merges; nothing is merged by default.
 */
export function dropMergedMinyanim<T extends { slot: PrayerTimeSlot; time: string }>(entries: T[]): T[] {
  const drop = new Set<T>();
  for (const e of entries) {
    const m = e.slot.mergeNearby;
    if (!m) continue;
    for (const o of entries) {
      if (o === e || o.slot.mergeNearby || drop.has(o) || drop.has(e)) continue;
      const x = parseTimeToMinutes(e.time);
      const y = parseTimeToMinutes(o.time);
      if (x < 0 || y < 0 || Math.abs(x - y) > m.withinMin) continue;
      drop.add(m.keep === 'netz' ? o : e);
    }
  }
  return drop.size ? entries.filter((e) => !drop.has(e)) : entries;
}

function splitCancelled(
  prayer: PrayerKind,
  entries: { slot: PrayerTimeSlot; time: string }[],
  active: ScheduleException[],
): { running: string[]; cancelled: CancelledMinyan[] } {
  const running: string[] = [];
  const cancelled: CancelledMinyan[] = [];
  const live = entries.filter((e) => !findCancellation(prayer, e.slot, e.time, active));
  const kept = new Set(dropMergedMinyanim(live));
  for (const e of entries) {
    const ex = findCancellation(prayer, e.slot, e.time, active);
    if (ex) cancelled.push({ time: e.time, reason: ex.reason });
    else if (kept.has(e) && !running.includes(e.time)) running.push(e.time);
  }
  // By today's real time: a netz minyan moves with the season, so it falls
  // before the fixed ones some days and after them on others.
  const byTime = (a: string, b: string) => parseTimeToMinutes(a) - parseTimeToMinutes(b);
  running.sort(byTime);
  cancelled.sort((a, b) => byTime(a.time, b.time));
  return { running, cancelled };
}

function cancelledOrUndefined(c: Partial<Record<PrayerKind, CancelledMinyan[]>>): PrayerTimes['cancelled'] {
  return Object.values(c).some((l) => l && l.length) ? c : undefined;
}

/** One weekday's times from weeklySchedule (1=Sunday … 6=Friday). */
function weekdaySchedule(
  weeklySchedule: WeeklySchedule | undefined,
  dayNum: number,
  zmanim?: ZmanimResult | null,
  date: Date = israelNow(),
  shabbatSchedule?: ShabbatSchedule,
  exceptions?: ScheduleException[],
): PrayerTimes {
  const active = exceptionsOn(exceptions, date);
  const resolve = (slots: PrayerTimeSlot[] = [], onlyToday = true) =>
    slots
      .filter((s) => (!onlyToday || slotRunsOnDay(s, dayNum, date)) && slotRunsInSeason(s, date))
      .map((slot) => ({ slot, time: resolveSlotTime(slot, zmanim, date) }))
      .filter((e) => e.time);

  // Erev Shabbat mincha lives in shabbatSchedule.minchaFriday, not in the
  // weekday board, so Friday has to read it from there too. Same time in both
  // places counts once.
  const minchaEntries = resolve(weeklySchedule?.mincha);
  if (dayNum === 6) minchaEntries.push(...resolve(fridayMinchaSlots(shabbatSchedule, date), false));
  minchaEntries.sort((a, b) => parseTimeToMinutes(a.time) - parseTimeToMinutes(b.time));

  const shacharit = splitCancelled('shacharit', resolve(weeklySchedule?.shacharit), active);
  const mincha = splitCancelled('mincha', minchaEntries, active);
  const maariv = splitCancelled('maariv', resolve(weeklySchedule?.maariv), active);

  return {
    shacharit: shacharit.running,
    mincha: mincha.running,
    maariv: maariv.running,
    cancelled: cancelledOrUndefined({
      shacharit: shacharit.cancelled, mincha: mincha.cancelled, maariv: maariv.cancelled,
    }),
  };
}

/** Erev Shabbat mincha / kabbalat Shabbat slots that run on `date`'s clock. */
export function fridayMinchaSlots(
  shabbatSchedule: ShabbatSchedule | undefined,
  date: Date = israelNow(),
): PrayerTimeSlot[] {
  return (shabbatSchedule?.minchaFriday ?? []).filter((s) => slotRunsInSeason(s, date));
}

/** Shabbat's times from shabbatSchedule — not filtered by day; see getTodaySchedule. */
function shabbatTimes(
  shabbatSchedule: ShabbatSchedule | undefined,
  zmanim?: ZmanimResult | null,
  date: Date = israelNow(),
  exceptions?: ScheduleException[],
): PrayerTimes | null {
  if (!shabbatSchedule) return null;
  const active = exceptionsOn(exceptions, date);
  const entries = (slots: PrayerTimeSlot[] = []) =>
    slots
      .filter((s) => slotRunsInSeason(s, date))
      .map((slot) => ({ slot, time: resolveSlotTime(slot, zmanim, date) }))
      .filter((e) => e.time);
  const shacharit = splitCancelled('shacharit', entries(shabbatSchedule.shacharit), active);
  const mincha = splitCancelled('mincha', entries(shabbatSchedule.mincha), active);
  const maariv = splitCancelled('maariv', entries(shabbatSchedule.maariv), active);
  return {
    shacharit: shacharit.running,
    mincha: mincha.running,
    maariv: maariv.running,
    cancelled: cancelledOrUndefined({
      shacharit: shacharit.cancelled, mincha: mincha.cancelled, maariv: maariv.cancelled,
    }),
  };
}

/**
 * How long after its posted time a minyan still counts as one you can join.
 *
 * A minyan does not end the minute it starts, and people arrive late: shacharit
 * runs long, so someone opening the app at 7:40 should still see the 7:30 one
 * and be told how far away it is. Mincha and maariv are short, so they drop off
 * sooner.
 */
export const STARTED_GRACE_MIN: Record<'shacharit' | 'mincha' | 'maariv', number> = {
  shacharit: 15,
  mincha:    10,
  maariv:    10,
};

/** The prayer that began most recently and is still within its grace window. */
export function getStartedPrayer(times: PrayerTimes): {
  type: 'shacharit' | 'mincha' | 'maariv';
  time: string;
  startedAgo: number;
} | null {
  const now = nowInMinutes();
  let best: { type: 'shacharit' | 'mincha' | 'maariv'; time: string; startedAgo: number } | null = null;
  for (const type of ['shacharit', 'mincha', 'maariv'] as const) {
    for (const t of times[type] ?? []) {
      const m = parseTimeToMinutes(t);
      const ago = now - m;
      if (m >= 0 && ago >= 0 && ago < STARTED_GRACE_MIN[type] && (!best || ago < best.startedAgo)) {
        best = { type, time: t, startedAgo: ago };
      }
    }
  }
  return best;
}

/**
 * The next prayer from now — today's if any is left, otherwise tomorrow's
 * first, flagged `tomorrow`.
 *
 * getNextPrayer stops at midnight, so after the last ma'ariv a list could only
 * say "nothing more today". That is most visible after Shabbat: the app is
 * closed from Friday sunset until Shabbat goes out, it reopens on the Shabbat
 * date, and nearly every shul has no Shabbat board — so it showed nothing,
 * when the useful answer is Sunday's shacharit.
 *
 * Tomorrow is read from its own board — Shabbat's for Friday, the weekday
 * schedule otherwise — never one day's times passed off as another's.
 * Anchored times for tomorrow resolve against today's zmanim, a minute or so
 * off at most.
 */
export function getNextPrayerTodayOrTomorrow(
  weeklySchedule: WeeklySchedule | undefined,
  shabbatSchedule?: ShabbatSchedule,
  zmanim?: ZmanimResult | null,
  exceptions?: ScheduleException[],
  /** Report a minyan that began within its grace window, with `startedAgo`. */
  includeStarted = false,
): { type: 'shacharit' | 'mincha' | 'maariv'; nextTime: string; tomorrow: boolean; startedAgo?: number } | null {
  const today = getTodaySchedule(weeklySchedule, shabbatSchedule, zmanim, exceptions);
  if (includeStarted && today) {
    const started = getStartedPrayer(today);
    if (started) return { type: started.type, nextTime: started.time, tomorrow: false, startedAgo: started.startedAgo };
  }
  const next = today ? getNextPrayer(today) : null;
  if (next) return { type: next.type, nextTime: next.nextTime, tomorrow: false };

  const dayNum = tomorrowDayNumber();
  // Tomorrow's own date, so the night the clocks change reads the right season.
  const tomorrow = israelNow();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tmrw = dayNum === 7
    ? shabbatTimes(shabbatSchedule, zmanim, tomorrow, exceptions)
    : weekdaySchedule(weeklySchedule, dayNum, zmanim, tomorrow, shabbatSchedule, exceptions);
  if (!tmrw) return null;
  let first: { type: 'shacharit' | 'mincha' | 'maariv'; nextTime: string } | null = null;
  for (const type of ['shacharit', 'mincha', 'maariv'] as const) {
    for (const t of tmrw[type]) {
      const m = parseTimeToMinutes(t);
      if (m >= 0 && (!first || m < parseTimeToMinutes(first.nextTime))) first = { type, nextTime: t };
    }
  }
  return first ? { ...first, tomorrow: true } : null;
}

// Parse "HH:MM" to minutes since midnight. Returns -1 for empty/unresolvable strings.
export function parseTimeToMinutes(t: string): number {
  if (!t || !t.includes(':')) return -1;
  const [h, m] = t.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return -1;
  return h * 60 + m;
}

export function minutesToDisplay(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function nowInMinutes(): number {
  const d = israelNow();
  return d.getHours() * 60 + d.getMinutes();
}

// Returns the next upcoming prayer for today
export function getNextPrayer(times: PrayerTimes): {
  type: 'shacharit' | 'mincha' | 'maariv';
  nextTime: string;
  allTimes: string[];
  hasMore: boolean;
} | null {
  const now = nowInMinutes();

  for (const type of ['shacharit', 'mincha', 'maariv'] as const) {
    const allTimes = times[type];
    if (!allTimes || allTimes.length === 0) continue;
    const upcoming = allTimes.filter((t) => parseTimeToMinutes(t) > now);
    if (upcoming.length > 0) {
      return { type, nextTime: upcoming[0], allTimes, hasMore: allTimes.length > 1 };
    }
  }
  return null;
}

export function formatPrayerLabel(type: string): string {
  return ['shacharit', 'mincha', 'maariv'].includes(type) ? i18n.t('profile.' + type) : type;
}

export function hebrewDayOfWeek(): string {
  return i18n.t('zman.d' + israelNow().getDay());
}

// 1=Sunday … 7=Saturday, wrapping around after Shabbat
export function tomorrowDayNumber(): number {
  const today = todayDayNumber();
  return today === 7 ? 1 : today + 1;
}

export function tomorrowDayOfWeek(): string {
  return i18n.t('zman.d' + ((israelNow().getDay() + 1) % 7));
}

/**
 * Human-readable label for a single slot, shown in the favourite slot picker.
 * Returns resolved "HH:MM" when zmanim are available, or the anchor formula
 * (e.g. "פלג +5׳") when they are not.
 */
export function getSlotLabel(slot: PrayerTimeSlot, zmanim?: ZmanimResult | null): string {
  slot = activeTiming(slot);
  if (slot.anchor) {
    // Try to resolve to an actual time
    if (zmanim) {
      const resolved = resolveSlotTime(slot, zmanim);
      if (resolved) return resolved;
    }
    // Fall back to formula
    return formatAnchorFormula(slot.anchor, slot.offsetMin ?? 0, slot.proportional);
  }
  return slot.time || '—';
}

// ─── Day formatting ────────────────────────────────────────────────────────────
const DAY_ABBREV: Record<number, string> = {
  get [1]() { return tr("א"); }, get [2]() { return tr("ב"); }, get [3]() { return tr("ג"); }, get [4]() { return tr("ד"); }, get [5]() { return tr("ה"); }, get [6]() { return tr("ו"); }, get [7]() { return tr("ש"); },
};

// Formats a days array:
//   [1,2,3,4,5,6] → "א-ו"   [1,2,3,4,5] → "א-ה"   [2,5] → "ב', ה'"
export function formatDays(days: number[]): string {
  if (!days || days.length === 0) return '';
  const sorted = [...days].sort((a, b) => a - b);
  const isConsecutive = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1);

  // Other languages use the short weekday names (Di, Lu, Ma, Me ...): the
  // single Hebrew letters would collapse Tuesday and Wednesday into "M".
  if (i18n.language !== 'he') {
    const name = (d: number) => tr(`${'אבגדהוש'[d - 1]}'`);
    return isConsecutive && sorted.length >= 3
      ? `${name(sorted[0])}–${name(sorted[sorted.length - 1])}`
      : sorted.map(name).join(', ');
  }
  if (isConsecutive && sorted.length >= 3) {
    return `${DAY_ABBREV[sorted[0]]}-${DAY_ABBREV[sorted[sorted.length - 1]]}`;
  }
  return sorted.map((d) => `${DAY_ABBREV[d]}'`).join(', ');
}
