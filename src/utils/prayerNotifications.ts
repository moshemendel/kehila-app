import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { Synagogue, Shiur, Gender } from '../types';
import { shiurAudience, audienceFits, defaultAudienceFor, collectShiurim, resolveShiurTime } from './shiurim';
import { ZmanimResult } from './zmanim';
import { resolveSlotTime, slotRunsInSeason, todayDayNumber, parseTimeToMinutes, exceptionsOn, slotRunsOnDay, findCancellation } from './prayerUtils';
import {
  FavoritesMap, FavoriteCustom, PrayerType,
} from '../context/FavoritesContext';
import { tr } from '../i18n/tr';

// ─── Notification handler ─────────────────────────────────────────────────────
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert:  true,
    shouldShowBanner: true,
    shouldShowList:   true,
    shouldPlaySound:  true,
    shouldSetBadge:   false,
  }),
});

// ─── Labels ───────────────────────────────────────────────────────────────────
const PRAYER_LABELS: Record<string, string> = {
  get shacharit() { return tr("שחרית"); },
  get mincha() { return tr("מנחה"); },
  get maariv() { return tr("ערבית"); },
};

// ─── Channels ─────────────────────────────────────────────────────────────────
/**
 * Two channels rather than one setting on one channel, because Android freezes
 * a channel's configuration the first time it is created — editing the values
 * below would do nothing for anyone who has already opened the app. So the
 * quiet and the loud variants are separate channels, and the user's choice
 * decides which one a reminder is posted to.
 */
export const CHANNEL_PRAYERS = 'prayers';
export const CHANNEL_PRAYERS_ALARM = 'prayers-alarm';

export function prayerChannelId(alarmSound: boolean | undefined): string {
  return alarmSound ? CHANNEL_PRAYERS_ALARM : CHANNEL_PRAYERS;
}

/**
 * Identifiers this module owns. Everything scheduled here is given one of
 * these prefixes explicitly; reminders scheduled elsewhere (events,
 * announcements) get auto-generated ids, so a prefix test tells the two apart
 * and lets a prayer reschedule leave other people's notifications alone.
 */
function isPrayerOwned(identifier: string): boolean {
  return identifier.startsWith('prayer-') || identifier.startsWith('shiur-');
}

/**
 * What the last completed run scheduled. PrayerNotificationScheduler re-runs
 * on every foreground resume (to catch the day rolling over) and on any change
 * to synagogues/settings/favourites, but the answer is usually identical —
 * and the work is dozens of sequential native calls, enough to visibly stall
 * the JS thread and make navigation feel stuck for seconds.
 *
 * Null on a cold start on purpose: notifications outlive the process, so the
 * first run of a session cannot assume what is already queued and always does
 * the full pass.
 */
let lastScheduleSignature: string | null = null;

// ─── Permissions ──────────────────────────────────────────────────────────────
export async function requestNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_PRAYERS, {
      name: tr("תזכורות תפילה"),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#1B3A6B',   // Colors.primary
      sound: 'default',
    });
    // Same reminder, routed to the alarm audio stream: it follows the alarm
    // volume rather than the (usually much lower) notification volume, and
    // Do Not Disturb normally lets alarms through — which is what makes a
    // 06:00 shacharit reminder actually arrive.
    await Notifications.setNotificationChannelAsync(CHANNEL_PRAYERS_ALARM, {
      name: tr("תזכורות תפילה (צלצול)"),
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 400, 200, 400, 200, 400],
      lightColor: '#1B3A6B',
      sound: 'default',
      audioAttributes: {
        usage: Notifications.AndroidAudioUsage.ALARM,
        contentType: Notifications.AndroidAudioContentType.SONIFICATION,
        flags: { enforceAudibility: true, requestHardwareAudioVideoSynchronization: false },
      },
    });
    // Required for admin push notifications that specify channelId: 'default'
    await Notifications.setNotificationChannelAsync('default', {
      name: tr("הודעות כלליות"),
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
  }
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

// ─── Public API ───────────────────────────────────────────────────────────────
export interface NotifSettings {
  minutesBefore: number;
  prayers: Array<PrayerType>;
  /** Post reminders to the alarm stream instead of the notification stream. */
  alarmSound?: boolean;
  /** Minutes before a starred event to remind. See utils/eventReminders. */
  eventLeadTimes?: number[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// collectShiurim lives in ./shiurim (it is pure, and shiurim.ts needs it, so
// defining it here made the two files import each other). Re-exported so
// existing imports from this module keep working.
export { collectShiurim };

/** True if a shiur applies on today's day number (1=Sun…7=Sat). */
function shiurAppliesToday(sh: Shiur, dayNum: number): boolean {
  if (!slotRunsInSeason(sh)) return false;
  return sh.days === 'daily' || (sh.days as number[]).includes(dayNum);
}

/** Slot indices to actually notify for, given the stored setting. */
function prayerSlotIndices(
  custom:    FavoriteCustom,
  type:      PrayerType,
  slotCount: number,
): number[] {
  const stored = custom[type];
  if (!stored || stored.length === 0) return [];
  return stored as number[];
}

function shiurIndices(
  custom:     FavoriteCustom,
  shiurCount: number,
): number[] {
  const stored = custom.shiurim;
  if (!stored) return [];
  if (stored === 'all') return Array.from({ length: shiurCount }, (_, i) => i);
  return stored as number[];
}

// ─── Main scheduler ───────────────────────────────────────────────────────────

/**
 * Cancels all previously scheduled prayer/shiur notifications and schedules
 * fresh ones for today based on the user's favorites.
 *
 * One notification per unique (type, timeMin) combination is fired so that
 * duplicate times across different synagogues collapse into one reminder.
 */
export async function schedulePrayerNotifications(
  synagogues: Synagogue[],
  zmanimFor:  (synagogue: Synagogue) => ZmanimResult | null,
  settings:   NotifSettings,
  favorites:  FavoritesMap,
  gender?:    Gender,
): Promise<void> {
  const dayNum = todayDayNumber();
  // A women's shiur does not remind a man, and the reverse. 'any' / unset → no
  // filter, so nobody is silently left out for not having answered.
  const wantAudience = defaultAudienceFor(gender);
  const suits = (sh: Shiur) => !wantAudience || audienceFits(shiurAudience(sh), wantAudience);
  const now    = new Date();
  const nowMs  = now.getTime();

  // key → { title, body, timeMin }  (deduped by key)
  const pending = new Map<string, { title: string; body: string; timeMin: number; synagogueId: string }>();

  // synagogueId is the one named in the body (the first to claim a deduped
  // slot), so tapping the notification opens the synagogue it mentions.
  function enqueue(key: string, title: string, body: string, timeMin: number, synagogueId: string) {
    if (!pending.has(key)) pending.set(key, { title, body, timeMin, synagogueId });
  }

  for (const syn of synagogues) {
    const setting = favorites[syn.id];
    if (!setting) continue;
    const zmanim = zmanimFor(syn);
    // A cancelled minyan (trip, etc.) must not remind anyone to leave for it.
    const cancelledToday = exceptionsOn(syn.scheduleExceptions, now);

    // ── 'all' mode: every prayer slot + every shiur ──────────────────────────
    if (setting === 'all') {
      // Prayers
      for (const type of settings.prayers) {
        for (const slot of syn.weeklySchedule[type] ?? []) {
          if (!slotRunsOnDay(slot, dayNum, now) || !slotRunsInSeason(slot)) continue;
          const timeStr = resolveSlotTime(slot, zmanim);
          if (!timeStr || findCancellation(type, slot, timeStr, cancelledToday)) continue;
          const timeMin = parseTimeToMinutes(timeStr);
          if (timeMin < 0) continue;
          enqueue(
            `prayer-${type}-${timeMin}`,
            tr("תפילת {{p0}}", { p0: PRAYER_LABELS[type] }),
            tr("בעוד {{minutesBefore}} דקות · {{name}}", { minutesBefore: settings.minutesBefore, name: syn.name }),
            timeMin,
            syn.id,
          );
        }
      }
      // Shiurim
      const allShiurim = collectShiurim(syn);
      for (const sh of allShiurim) {
        if (!shiurAppliesToday(sh, dayNum) || !suits(sh)) continue;
        const timeMin = parseTimeToMinutes(resolveShiurTime(sh, zmanim));
        if (timeMin < 0) continue;
        enqueue(
          `shiur-${sh.id}-${timeMin}`,
          tr("שיעור: {{title}}", { title: sh.title }),
          tr("בעוד {{minutesBefore}} דקות · {{p1}}{{name}}", { minutesBefore: settings.minutesBefore, p1: sh.rabbi ? sh.rabbi + ' · ' : '', name: syn.name }),
          timeMin,
          syn.id,
        );
      }
      continue;
    }

    // ── custom mode ───────────────────────────────────────────────────────────
    const custom = setting as FavoriteCustom;

    // Prayers
    for (const type of settings.prayers) {
      const slots    = syn.weeklySchedule[type] ?? [];
      const indices  = prayerSlotIndices(custom, type, slots.length);
      for (const idx of indices) {
        const slot = slots[idx];
        if (!slot || !slotRunsOnDay(slot, dayNum, now) || !slotRunsInSeason(slot)) continue;
        const timeStr = resolveSlotTime(slot, zmanim);
        if (!timeStr || findCancellation(type, slot, timeStr, cancelledToday)) continue;
        const timeMin = parseTimeToMinutes(timeStr);
        if (timeMin < 0) continue;
        enqueue(
          `prayer-${type}-${timeMin}`,
          tr("תפילת {{p0}}", { p0: PRAYER_LABELS[type] }),
          tr("בעוד {{minutesBefore}} דקות · {{name}}", { minutesBefore: settings.minutesBefore, name: syn.name }),
          timeMin,
          syn.id,
        );
      }
    }

    // Shiurim
    const allShiurim = collectShiurim(syn);
    const selIndices = shiurIndices(custom, allShiurim.length);
    for (const idx of selIndices) {
      const sh = allShiurim[idx];
      if (!sh || !shiurAppliesToday(sh, dayNum) || !suits(sh)) continue;
      const timeMin = parseTimeToMinutes(resolveShiurTime(sh, zmanim));
      if (timeMin < 0) continue;
      enqueue(
        `shiur-${sh.id}-${timeMin}`,
        tr("שיעור: {{title}}", { title: sh.title }),
        tr("בעוד {{minutesBefore}} דקות · {{p1}}{{name}}", { minutesBefore: settings.minutesBefore, p1: sh.rabbi ? sh.rabbi + ' · ' : '', name: syn.name }),
        timeMin,
        syn.id,
      );
    }
  }

  // ── Work out what actually needs scheduling ──────────────────────────────
  const channelId = prayerChannelId(settings.alarmSound);
  const toSchedule: Array<{ identifier: string; title: string; body: string; seconds: number; synagogueId: string }> = [];

  for (const [identifier, { title, body, timeMin, synagogueId }] of pending) {
    const triggerMin  = timeMin - settings.minutesBefore;
    const triggerDate = new Date(now);
    triggerDate.setHours(Math.floor(triggerMin / 60), triggerMin % 60, 0, 0);

    const secondsUntil = Math.floor((triggerDate.getTime() - nowMs) / 1000);
    if (secondsUntil <= 0) continue;

    toSchedule.push({ identifier, title, body, seconds: secondsUntil, synagogueId });
  }

  // Bail before touching the bridge at all when this run would reproduce the
  // previous one. Times are bucketed to the minute so that resuming the app
  // a few seconds later — the common case — still counts as unchanged rather
  // than redoing everything because `secondsUntil` ticked down.
  const signature = [
    channelId,
    ...toSchedule
      .map((n) => `${n.identifier}@${Math.round((nowMs + n.seconds * 1000) / 60_000)}`)
      .sort(),
  ].join('|');
  if (signature === lastScheduleSignature) return;

  // ── Replace this module's own notifications ──────────────────────────────
  // Cancel and schedule in parallel: each call is a round trip to the native
  // scheduler, and awaiting dozens of them in series is what made returning
  // to the app feel frozen.
  await cancelAllPrayerNotifications();

  await Promise.all(
    toSchedule.map((n) =>
      Notifications.scheduleNotificationAsync({
        identifier: n.identifier,
        content: {
          title: n.title,
          body: n.body,
          sound: 'default',
          // Read by navigateFromNotification on tap.
          data: { screen: 'SynagogueDetail', params: { synagogueId: n.synagogueId } },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: n.seconds,
          repeats: false,
          ...(Platform.OS === 'android' ? { channelId } : {}),
        },
      }).catch(() => {}),
    ),
  );

  lastScheduleSignature = signature;
}

/**
 * Cancel only what this module scheduled.
 *
 * This used to be cancelAllScheduledNotificationsAsync(), which also wiped the
 * community-event and synagogue-announcement reminders — and those keep their
 * own AsyncStorage record of what is scheduled, so reconcileReminders saw a
 * matching signature, concluded nothing needed doing, and never rebuilt them.
 * Every prayer reschedule silently destroyed them; since a reschedule runs on
 * every foreground resume, in practice they did not survive the app being
 * backgrounded.
 *
 * Prayer notifications carry deterministic `prayer-*` / `shiur-*` identifiers
 * while event reminders get auto-generated ones, so ownership is decidable.
 */
export async function cancelAllPrayerNotifications(): Promise<void> {
  lastScheduleSignature = null;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => isPrayerOwned(n.identifier))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})),
    );
  } catch {
    // Never let notification bookkeeping take the app down.
  }
}
