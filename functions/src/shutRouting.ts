/**
 * Who should answer a question of halacha, and when — by topic, by halachic
 * tradition (shita) and by time. Pure, so it can be checked without Firebase.
 * See docs/shut-plan.md §5 and docs/shut-national-plan.md.
 *
 * A "desk" is one team of rabbis with its own shifts: a city's, or קהילה's
 * national team. These functions look at one desk; shut.ts decides which desk.
 *
 * Several rabbis may be on shift at once, each for their own topics, so two
 * questions sent at the same moment on different topics go to different
 * rabbis. Among several who fit, the one with the fewest open questions gets
 * it, then the one who was given a question longest ago.
 */

export interface ShutTopic { id: string; name: string; sensitive?: boolean }
/** A halachic tradition an asker may ask by (Sephardi per Rav Ovadia, Ashkenazi…). */
export interface ShutShita { id: string; name: string }
export interface ShutRabbi {
  rabbiId: string;
  topicIds: string[] | 'all';
  /** The traditions the rabbi rules by; absent or empty = a general rabbi. */
  shitaIds?: string[];
}
export interface ShutShift {
  id: string; day: number; from: string; to: string;
  rabbiId: string; backupRabbiId?: string; topicIds?: string[];
}
export interface ShutSettings {
  enabled: boolean;
  targetMinutes: number;
  /** The national list (config/shut), the same at every desk. */
  topics: ShutTopic[];
  rabbis: ShutRabbi[];
  schedule: ShutShift[];
  fallbackRabbiId?: string;
}

const TZ = 'Asia/Jerusalem';
const DAY = 24 * 60;

/** Day of week (0 = Sunday) and minutes since midnight, Israel time. */
export function israelClock(at: Date): { day: number; minutes: number; ymd: [number, number, number] } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric',
    day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(at).map((p) => [p.type, p.value]));
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return {
    day,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    ymd: [Number(parts.year), Number(parts.month), Number(parts.day)],
  };
}

/** The instant at a local Israel date and time. */
export function israelInstant(y: number, m: number, d: number, minutes: number): Date {
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  // The offset at the guess, then once more at the corrected time, which
  // settles a guess that fell on the other side of a clock change.
  const offsetAt = (t: number) => {
    const c = israelClock(new Date(t));
    return Date.UTC(c.ymd[0], c.ymd[1] - 1, c.ymd[2], 0, c.minutes) - t;
  };
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first));
}

export const toMinutes = (hhmm: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

export function validShift(s: ShutShift): boolean {
  const from = toMinutes(s.from), to = toMinutes(s.to);
  return Number.isInteger(s.day) && s.day >= 0 && s.day <= 6
    && from >= 0 && to <= DAY && from < to && !!s.rabbiId;
}

/**
 * How a rabbi on a shift covers a topic: 'topic' when it is one of theirs,
 * 'all' when they take every topic, null when not at all. A rabbi missing from
 * settings.rabbis takes every topic, so a city that never assigned topics
 * routes by time alone.
 */
export function coverage(settings: ShutSettings, rabbiId: string, topicId: string, shift?: ShutShift): 'topic' | 'all' | null {
  if (shift?.topicIds?.length) return shift.topicIds.includes(topicId) ? 'topic' : null;
  const r = settings.rabbis.find((x) => x.rabbiId === rabbiId);
  if (!r || r.topicIds === 'all' || r.topicIds.length === 0) return 'all';
  return r.topicIds.includes(topicId) ? 'topic' : null;
}

export interface Candidate { rabbiId: string; backupRabbiId?: string; match: 'topic' | 'all' }

/**
 * The rabbis who may take a question on this topic right now: those whose
 * topic it is first, then those who take everything. `linked` are the rabbis
 * with an account — a rabbi nobody can notify is no one to route to.
 * `everyone` keeps the catch-all rabbis even where the topic has its own.
 */
export function onDutyNow(settings: ShutSettings, topicId: string, now: Date, linked: Set<string>, everyone = false): Candidate[] {
  const out: Candidate[] = [];
  const add = (c: Candidate) => { if (!out.some((o) => o.rabbiId === c.rabbiId)) out.push(c); };
  const shifts = settings.schedule.filter(validShift);
  if (shifts.length === 0) {
    // No schedule: every linked rabbi is on duty, by their topics.
    for (const rabbiId of linked) {
      const match = coverage(settings, rabbiId, topicId);
      if (match) add({ rabbiId, match });
    }
  } else {
    const { day, minutes } = israelClock(now);
    for (const s of shifts) {
      if (s.day !== day || minutes < toMinutes(s.from) || minutes >= toMinutes(s.to)) continue;
      if (!linked.has(s.rabbiId)) continue;
      const match = coverage(settings, s.rabbiId, topicId, s);
      if (match) add({ rabbiId: s.rabbiId, backupRabbiId: s.backupRabbiId, match });
    }
  }
  const topic = out.filter((c) => c.match === 'topic');
  return topic.length && !everyone ? topic : out;
}

/** Whether a rabbi of this desk rules by the tradition the asker asked by. */
export function knowsShita(settings: ShutSettings, rabbiId: string, shitaId: string): boolean {
  return !!settings.rabbis.find((r) => r.rabbiId === rabbiId)?.shitaIds?.includes(shitaId);
}

/** Fewest open questions first, then the one given a question longest ago. */
export function pickRabbi(
  candidates: Candidate[], openCount: Map<string, number>, lastAssigned: Record<string, number>,
): Candidate | null {
  if (!candidates.length) return null;
  return [...candidates].sort((a, b) =>
    (openCount.get(a.rabbiId) ?? 0) - (openCount.get(b.rabbiId) ?? 0)
    || (lastAssigned[a.rabbiId] ?? 0) - (lastAssigned[b.rabbiId] ?? 0))[0];
}

/**
 * When the next shift that can take this topic starts, within a week; null if
 * none ever does. `quiet` says whether a moment is Shabbat or Yom Tov, when a
 * shift does not count.
 */
export function nextShiftStart(
  settings: ShutSettings, topicId: string, now: Date, linked: Set<string>, quiet: (at: Date) => boolean,
): Date | null {
  const shifts = settings.schedule.filter((s) => validShift(s) && linked.has(s.rabbiId));
  const fits = (s: ShutShift) => !!coverage(settings, s.rabbiId, topicId, s);
  // Shifts for the topic itself first; a catch-all shift only if none exists.
  const own = shifts.filter((s) => coverage(settings, s.rabbiId, topicId, s) === 'topic');
  const pool = own.length ? own : shifts.filter(fits);
  const today = israelClock(now);
  let best: Date | null = null;
  for (let d = 0; d <= 7 && !best; d++) {
    const date = new Date(Date.UTC(today.ymd[0], today.ymd[1] - 1, today.ymd[2] + d));
    const day = (today.day + d) % 7;
    const starts = pool.filter((s) => s.day === day).map((s) => toMinutes(s.from)).sort((a, b) => a - b);
    for (const start of starts) {
      const at = israelInstant(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), start);
      if (at.getTime() <= now.getTime() || quiet(new Date(at.getTime() + 60_000))) continue;
      best = at;
      break;
    }
  }
  return best;
}

/** Whether anyone at all is on shift now — escalations wait for daytime. */
export function anyShiftNow(settings: ShutSettings, now: Date): boolean {
  const shifts = settings.schedule.filter(validShift);
  if (shifts.length === 0) return true;
  const { day, minutes } = israelClock(now);
  return shifts.some((s) => s.day === day && minutes >= toMinutes(s.from) && minutes < toMinutes(s.to));
}

/**
 * Who an overdue question goes to next: the shift's backup, then another
 * rabbi on shift for the topic, then the city's rabbi. Never someone it
 * already went to. Null = the chain has ended.
 */
export function nextInChain(
  settings: ShutSettings, topicId: string, now: Date, linked: Set<string>,
  tried: string[], backupRabbiId?: string,
): string | null {
  const chain = [
    backupRabbiId,
    ...onDutyNow(settings, topicId, now, linked).map((c) => c.rabbiId),
    settings.fallbackRabbiId,
  ];
  return chain.find((r): r is string => !!r && linked.has(r) && !tried.includes(r)) ?? null;
}
