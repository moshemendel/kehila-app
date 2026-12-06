import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { JewishCalendar } from 'kosher-zmanim';
import { tr } from '../i18n/tr';

/**
 * A general "good morning" notification, once a day, for everyone — guests
 * included. The prayer reminders only exist for starred synagogues and only
 * after the master switch is turned on (it defaults off), so a fresh guest got
 * nothing local at all.
 *
 * Queued as a rolling window of dated notifications rather than one repeating
 * trigger so that it can skip Shabbat and yom tov (no notification should
 * arrive when the phone is not supposed to be in use) and can vary the text.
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

const MESSAGES: Array<{ title: string; body: string }> = [
  { get title() { return tr("בוקר טוב 🌅"); }, get body() { return tr("זמני היום, זמני תפילה ועדכוני הקהילה מחכים לך באפליקציה"); } },
  { get title() { return tr("מה חדש בקהילה?"); }, get body() { return tr("הציצו בהודעות, בשיעורים ובאירועים של היום"); } },
  { get title() { return tr("זמני היום"); }, get body() { return tr("זמני תפילה וזמנים הלכתיים להיום, במקום אחד"); } },
  { get title() { return tr("יום טוב לקהילה"); }, get body() { return tr("בדקו מה קורה בבתי הכנסת בעיר שלכם היום"); } },
  { get title() { return tr("תפילה ושיעורים"); }, get body() { return tr("הלוז של בתי הכנסת והשיעורים להיום מוכן"); } },
];

function isRestDay(date: Date): boolean {
  try {
    const cal = new JewishCalendar(date);
    cal.setInIsrael(true);
    return cal.isAssurBemelacha();
  } catch {
    return false;
  }
}

/**
 * Makes the queued daily notifications match the coming week. Permission is
 * only checked, never requested here — the prayer scheduler already asks, and a
 * second system prompt would be noise. Returns false when nothing was queued
 * for want of permission.
 */
export async function syncDailyReminders(): Promise<boolean> {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return false;

    const pending = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      pending
        .filter((n) => n.identifier.startsWith(ID_PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})),
    );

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

      // By date, not by loop index, so a given day keeps its text across re-syncs.
      const msg = MESSAGES[Math.floor(at.getTime() / 86_400_000) % MESSAGES.length];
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
