import { useCallback } from 'react';
import { Linking } from 'react-native';
import { AppAlert as Alert } from '../components/AppAlert';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import { useNotifications } from '../context/NotificationsContext';
import { tr } from '../i18n/tr';

const IS_EXPO_GO = Constants.executionEnvironment === 'storeClient';

/**
 * Call right after the user stars a synagogue or sets an event reminder.
 *
 * A star does nothing audible unless two things are true: the in-app reminders
 * switch is on, and the phone lets the app post notifications. When either is
 * missing the star is still saved (nothing is lost), but the user is told why
 * it will stay silent and sent to the settings that fix it — the reminders
 * screen for the switch, the system settings for a blocked permission. Both
 * are a push, so the back button returns to where they were.
 *
 * Resolves quietly when everything is already on.
 */
export function useReminderGate() {
  const navigation = useNavigation<any>();
  const { enabled } = useNotifications();

  return useCallback(async () => {
    if (IS_EXPO_GO) return;

    let granted = false;
    try {
      let perm = await Notifications.getPermissionsAsync();
      if (perm.status !== 'granted' && perm.canAskAgain) {
        perm = await Notifications.requestPermissionsAsync();
      }
      granted = perm.status === 'granted';
    } catch {
      return; // never block the star on a failed check
    }

    if (!granted) {
      Alert.alert(
        tr("התראות חסומות"),
        tr("הסימון ישאר, אבל לא יתקבלו תזכורות עד לאישור התראות באפליקציה. לאישור לחץ על ״הפעל״."),
        [
          { text: tr("הפעל"), onPress: () => { Linking.openSettings().catch(() => {}); } },
          { text: tr("לא עכשיו"), style: 'cancel' },
        ],
      );
      return;
    }

    if (!enabled) {
      Alert.alert(
        tr("התזכורות כבויות"),
        tr("הסימון נשאר, אבל לא יתקבלו תזכורות עד להפעלת השירות. להפעלה לחץ על ״הפעל״."),
        [
          { text: tr("הפעל"), onPress: () => navigation.navigate('ProfileNotifications') },
          { text: tr("לא עכשיו"), style: 'cancel' },
        ],
      );
    }
  }, [enabled, navigation]);
}
