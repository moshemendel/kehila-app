import type { Shiur, ShiurAudience, Synagogue, Gender, StudyFramework, StudyFrameworkKind, StudyFrameworkAudience, PrayerTimeSlot, ShiurPrayerRef } from '../types';
import type { ZmanimResult } from './zmanim';
import { describeAnchor, resolveSlotTime, slotRunsInSeason, slotKeyOf, fridayMinchaSlots, parseTimeToMinutes, minutesToDisplay } from './prayerUtils';

/** Where a shiur tied to one of the shul's own minyanim finds that minyan. */
export interface ShiurTimeCtx { synagogue: Synagogue; date: Date }

const PRAYER_NAME = { shacharit: 'שחרית', mincha: 'מנחה', maariv: 'ערבית' };

type Prayer = 'shacharit' | 'mincha' | 'maariv';

export interface Minyan { prayer: Prayer; scope: 'weekday' | 'shabbat'; index: number; slot: PrayerTimeSlot }

/** What a shiur's `slotId` is matched against: the slot's own id, or — for a slot
 *  that never got one — an id derived from its rule and days (the console uses
 *  this; it breaks if that slot's time is edited). */
export function minyanId(m: Minyan): string {
  return m.slot.id ?? `legacy:${m.scope}:${m.prayer}:${slotKeyOf(m.slot)}:${(m.slot.days ?? []).join(',')}`;
}

/** Every shacharit / mincha / maariv slot a synagogue has, weekday and Shabbat. */
export function listMinyanim(syn: Pick<Synagogue, 'weeklySchedule' | 'shabbatSchedule'>): Minyan[] {
  const out: Minyan[] = [];
  for (const prayer of ['shacharit', 'mincha', 'maariv'] as const) {
    (syn.weeklySchedule?.[prayer] ?? []).forEach((slot, index) => out.push({ prayer, scope: 'weekday', index, slot }));
    (syn.shabbatSchedule?.[prayer] ?? []).forEach((slot, index) => out.push({ prayer, scope: 'shabbat', index, slot }));
  }
  return out;
}

/** Start of the shul's earliest `prayer` minyan on a day, in minutes; -1 if none runs.
 *  Only used by a ref that names a prayer without a specific minyan. */
function prayerStartMinutes(
  syn: Synagogue, prayer: Prayer, dayNum: number, date: Date, zmanim?: ZmanimResult | null,
): number {
  const slots = dayNum === 7
    ? (syn.shabbatSchedule?.[prayer] ?? [])
    : [
        ...(syn.weeklySchedule?.[prayer] ?? []).filter((s) => (s.days ?? []).includes(dayNum)),
        ...(dayNum === 6 && prayer === 'mincha' ? fridayMinchaSlots(syn.shabbatSchedule, date) : []),
      ];
  const times = slots
    .filter((s) => slotRunsInSeason(s, date))
    .map((s) => parseTimeToMinutes(resolveSlotTime(s, zmanim)))
    .filter((t) => t >= 0);
  return times.length ? Math.min(...times) : -1;
}

/** A shiur's start as "HH:MM" — computed from zmanim when anchored, or from the
 *  shul's own minyan when `relativeTo` is set (needs `ctx`). '' if unresolvable:
 *  the minyan is gone or out of season, or the shiur counts from the prayer's end
 *  and the minyan has no durationMin. */
export function resolveShiurTime(sh: Shiur, zmanim?: ZmanimResult | null, ctx?: ShiurTimeCtx): string {
  if (sh.relativeTo) {
    if (!ctx) return '';
    const ref = sh.relativeTo;
    let start: number;
    let slot: PrayerTimeSlot | undefined;
    if (ref.slotId) {
      slot = listMinyanim(ctx.synagogue).find((m) => minyanId(m) === ref.slotId)?.slot;
      if (!slot || !slotRunsInSeason(slot, ctx.date)) return '';
      start = parseTimeToMinutes(resolveSlotTime(slot, zmanim));
    } else {
      const shown = ctx.date.getDay() === 6 ? 7 : ctx.date.getDay() + 1;
      const days = shiurDays(sh);
      const dayNum = days.includes(shown) ? shown : days[0];
      if (!dayNum) return '';
      start = prayerStartMinutes(ctx.synagogue, ref.prayer, dayNum, ctx.date, zmanim);
    }
    if (start < 0) return '';
    if (ref.edge === 'end') {
      if (!slot?.durationMin) return '';
      start += slot.durationMin;
    }
    return minutesToDisplay(Math.max(0, start + ref.offsetMin));
  }
  return resolveSlotTime(sh, zmanim);
}

/** "30 דקות אחרי ערבית" / "שעה לפני מנחה" / "10 דקות אחרי סיום שחרית" */
export function describePrayerRef(ref: ShiurPrayerRef): string {
  const name = PRAYER_NAME[ref.prayer];
  const target = ref.edge === 'end' ? `סיום ${name}` : name;
  const n = Math.abs(ref.offsetMin);
  if (n === 0) return ref.edge === 'end' ? `מיד אחרי ${target}` : `עם ${name}`;
  return `${n} דקות ${ref.offsetMin > 0 ? 'אחרי' : 'לפני'} ${target}`;
}

/** Whether a shiur has any time rule at all — a fixed time, a zman, or a minyan.
 *  Without one the city-wide list (which is sorted by time) cannot place it. */
export function shiurHasTime(sh: Shiur): boolean {
  return !!sh.anchor || !!sh.relativeTo || /^\d{1,2}:\d{2}$/.test(sh.time ?? '');
}

/** The shiur's time as the rule it follows: the clock time, or "20 דקות לפני השקיעה". */
export function shiurRuleLabel(sh: Shiur): string {
  if (sh.relativeTo) return describePrayerRef(sh.relativeTo);
  return sh.anchor ? describeAnchor(sh.anchor, sh.offsetMin ?? 0, sh.proportional) : (sh.time ?? '');
}

/** Collect all shiurim from every location they can appear in a synagogue.
 *  Handles null values that Firestore can return for missing array fields. */
export function collectShiurim(syn: Synagogue): Shiur[] {
  const map = new Map<string, Shiur>();
  const add = (list?: Shiur[] | null) =>
    (list ?? []).forEach((sh) => sh && map.set(sh.id, sh));
  add(syn.weeklySchedule?.shiurim);
  add(syn.shabbatSchedule?.shiurim);
  add(syn.shiurim);
  return Array.from(map.values());
}

/**
 * Subjects a shiur can be filed under. Fixed rather than free text so the filter
 * has a handful of chips instead of one per spelling; "אחר" catches the rest.
 */
export const SHIUR_TOPICS = [
  'גמרא', 'הלכה', 'פרשת שבוע', 'מוסר ומחשבה', 'תנ"ך', 'חסידות', 'אמונה', 'אחר',
] as const;

export const AUDIENCE_LABEL: Record<ShiurAudience, string> = {
  men: 'גברים', women: 'נשים', all: 'כולם',
};

// Checked in order, first hit wins. Keywords are matched against title and
// description, so a shiur filed before `topic` existed still lands somewhere
// sensible instead of all piling into "אחר".
const TOPIC_KEYWORDS: [string, RegExp][] = [
  ['גמרא',       /גמרא|גמ'|מסכת|תלמוד|דף יומי|בבא|סוגי/],
  ['הלכה',       /הלכ|שולחן ערוך|שו"ע|משנה ברורה|פסק|דיני/],
  ['פרשת שבוע',  /פרשת|פרשה|פרשת השבוע|חומש|שבועית/],
  ['תנ"ך',       /תנ"ך|תנך|נביא|תהילים|ספר |נ"ך/],
  ['חסידות',     /חסיד|תניא|ליקוטי|ברסלב|שיחות/],
  ['מוסר ומחשבה', /מוסר|מסילת ישרים|מחשבה|שערי|חובות הלבבות|יראת/],
  ['אמונה',      /אמונה|בטחון|ביטחון|השגחה/],
];

const WOMEN_RE = /לנשים|נשים|לבנות|בנות|אמהות|אימהות/;
const MEN_RE   = /לגברים|גברים|לאברכים|אברכים|לבחורים|בחורים/;

export function shiurTopic(sh: Shiur): string {
  if (sh.topic && (SHIUR_TOPICS as readonly string[]).includes(sh.topic)) return sh.topic;
  const hay = `${sh.title ?? ''} ${sh.description ?? ''}`;
  for (const [topic, re] of TOPIC_KEYWORDS) if (re.test(hay)) return topic;
  return 'אחר';
}

/** Stated audience, else a best guess from the wording, else everyone. */
export function shiurAudience(sh: Shiur): ShiurAudience {
  if (sh.audience === 'men' || sh.audience === 'women' || sh.audience === 'all') return sh.audience;
  const hay = `${sh.title ?? ''} ${sh.description ?? ''}`;
  if (WOMEN_RE.test(hay)) return 'women';
  if (MEN_RE.test(hay))   return 'men';
  return 'all';
}

/** Does a shiur for `audience` suit someone who picked `want`? 'all' fits anyone. */
export function audienceFits(audience: ShiurAudience, want: 'men' | 'women'): boolean {
  return audience === 'all' || audience === want;
}

/** What sendPushToCity wants for an item's audience: 'all'/absent → no gender filter. */
export function pushAudience(audience?: ShiurAudience): 'men' | 'women' | undefined {
  return audience === 'men' || audience === 'women' ? audience : undefined;
}

/** The audience filter an account should start with. 'any'/absent → none. */
export function defaultAudienceFor(gender?: Gender): 'men' | 'women' | null {
  return gender === 'male' ? 'men' : gender === 'female' ? 'women' : null;
}

export function shiurDays(sh: Shiur): number[] {
  return sh.days === 'daily' ? [1, 2, 3, 4, 5, 6, 7] : Array.isArray(sh.days) ? sh.days : [];
}

export interface ShiurItem {
  key: string;
  synagogue: Synagogue;
  shiur: Shiur;
  topic: string;
  audience: ShiurAudience;
  days: number[];
  timeMinutes: number;
  /** Set for an anchored shiur: the rule behind the resolved time. */
  rule?: string;
}

/** Every shiur in the city as one flat list; rows with an unreadable time are dropped.
 *  `zmanimFor` resolves anchored shiurim against each shul's own zmanim. */
export function collectCityShiurim(
  synagogues: Synagogue[],
  parseTime: (t: string) => number,
  zmanimFor?: (synagogue: Synagogue) => ZmanimResult | null,
  /** The day on screen — a shiur tied to a minyan reads that day's board. */
  date: Date = new Date(),
): ShiurItem[] {
  const out: ShiurItem[] = [];
  for (const synagogue of synagogues) {
    const zmanim = zmanimFor ? zmanimFor(synagogue) : null;
    for (const shiur of collectShiurim(synagogue)) {
      // A shiur with no resolvable time is not in the city-wide list: it is sorted
      // and shown by time. It still shows on its synagogue's page.
      const timeMinutes = parseTime(resolveShiurTime(shiur, zmanim, { synagogue, date }) ?? '');
      if (timeMinutes < 0) continue;
      out.push({
        key: `${synagogue.id}-${shiur.id}`,
        synagogue, shiur,
        topic: shiurTopic(shiur),
        audience: shiurAudience(shiur),
        days: shiurDays(shiur),
        timeMinutes,
        rule: shiur.anchor || shiur.relativeTo ? shiurRuleLabel(shiur) : undefined,
      });
    }
  }
  return out;
}

export const FRAMEWORK_KIND_LABEL: Record<StudyFrameworkKind, string> = {
  get kollel() { return 'כולל'; }, get midrashia() { return 'מדרשיה'; },
};
export const FRAMEWORK_AUDIENCE_LABEL: Record<StudyFrameworkAudience, string> = {
  get 'baalei-batim'() { return 'בעלי בתים'; }, get avrechim() { return 'אברכים'; }, get all() { return 'כולם'; },
};

export interface FrameworkItem {
  key: string;
  synagogue: Synagogue;
  fw: StudyFramework;
  days: number[];
  timeMinutes: number;
}

/** Every kollel and midrashia in the city as one flat list: baalei batim first
 *  (the audience the category exists for), then by start time. */
export function collectCityFrameworks(
  synagogues: Synagogue[],
  parseTime: (t: string) => number,
): FrameworkItem[] {
  const out: FrameworkItem[] = [];
  for (const synagogue of synagogues) {
    for (const fw of synagogue.studyFrameworks ?? []) {
      if (!fw) continue;
      const timeMinutes = parseTime(fw.time ?? '');
      if (timeMinutes < 0) continue;
      out.push({
        key: `${synagogue.id}-${fw.id}`, synagogue, fw, timeMinutes,
        days: fw.days === 'daily' ? [1, 2, 3, 4, 5, 6, 7] : Array.isArray(fw.days) ? fw.days : [],
      });
    }
  }
  const rank = (i: FrameworkItem) => (i.fw.audience === 'baalei-batim' ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || a.timeMinutes - b.timeMinutes);
}
