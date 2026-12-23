import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { JewishCalendar } from 'kosher-zmanim';
import { tr } from '../i18n/tr';
import { dailyDigest, type DigestPlace } from './dailyDigest';
import type { ZmanimSettings } from './zmanim';

/**
 * A morning notification with the day's own facts (see dailyDigest), for everyone — guests
 * included. The prayer reminders only exist for starred synagogues and only
 * after the master switch is turned on (it defaults off), so a fresh guest got
 * nothing local at all.
 *
 * Queued as a rolling window of dated notifications rather than one repeating
 * trigger so that it can skip Shabbat and yom tov (no notification should
 * arrive when the phone is not supposed to be in use) and so that each carries
 * its own day's text. A city can turn it off in the console (City.dailyReminder).
 * The scheduler re-syncs on every foreground resume, so the window rolls
 * forward by itself.
 */

const CHANNEL = 'daily';
const ID_PREFIX = 'daily-';
// iOS keeps at most 64 pending local notifications, shared with prayer, event
// and omer reminders — a short window is plenty since it refreshes on resume.
const WINDOW_DAYS = 7;
const HOUR = 8;
const MINUTE = 0;

function isRestDay(date: Date): boolean {
  try {
    const cal = new JewishCalendar(date);
    cal.setInIsrael(true);
    return cal.isAssurBemelacha();
  } catch {
    return false;
  }
}

export interface DailyReminderInput {
  /** The city's switch, set in the console. */
  enabled: boolean;
  place: DigestPlace;
  settings: ZmanimSettings;
}

// One sync at a time: a run that started before the city's switch went off must
// not queue notifications after the run that cleared them.
let last: Promise<unknown> = Promise.resolve();

export function syncDailyReminders(input: DailyReminderInput): Promise<boolean> {
  const run = last.then(() => sync(input));
  last = run;
  return run;
}

/**
 * Makes the queued daily notifications match the coming week. Permission is
 * only checked, never requested here — the prayer scheduler already asks, and a
 * second system prompt would be noise. Returns false when nothing was queued
 * for want of permission.
 */
async function sync({ enabled, place, settings }: DailyReminderInput): Promise<boolean> {
  try {
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      pending
        .filter((n) => n.identifier.startsWith(ID_PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})),
    );

    if (!enabled) return true;

    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return false;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: tr("עדכון יומי"),
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: 'default',
      });
    }

    const now = Date.now();
    for (let i = 0; i < WINDOW_DAYS; i++) {
      const day = new Date();
      day.setDate(day.getDate() + i);
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), HOUR, MINUTE, 0);
      if (at.getTime() <= now + 30_000) continue;
      if (isRestDay(at)) continue;

      const msg = dailyDigest(at, place, settings);
      await Notifications.scheduleNotificationAsync({
        identifier: `${ID_PREFIX}${at.getFullYear()}-${at.getMonth() + 1}-${at.getDate()}`,
        content: { title: msg.title, body: msg.body, sound: 'default', data: { screen: 'Home' } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: at,
          ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
        },
      }).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}
