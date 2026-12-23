import { useEffect, useRef } from 'react';
import { AppAlert as Alert } from './AppAlert';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';
import { useCityId } from '../hooks/useCityId';
import { useCities } from '../hooks/useCities';
import { useAppForegroundTick } from '../hooks/useAppForegroundTick';
import { tr } from '../i18n/tr';

/** The last place asked about. The stored name predates saving it on show. */
const PROMPTED_KEY = '@city_gps_prompt_dismissed_v1';

// Headless — on each app-foreground, silently checks whether the device's GPS
// location is in a different city than the one currently being browsed, and
// offers to switch (reusing the same fuzzy name-matching as CityPicker's own
// "detect my location" button). If GPS points somewhere with no matching city
// in the system, says so instead. Never prompts for OS location permission
// more than once, and never re-asks about the same detected place twice in a
// row — remembered locally across app restarts.
export default function CityGpsPrompt() {
  const { isDemo, switchCity } = useAuth();
  const currentCityId = useCityId();
  const { cities } = useCities();
  const foregroundTick = useAppForegroundTick();
  const checking = useRef(false);

  useEffect(() => {
    if (isDemo || cities.length === 0 || checking.current) return;
    checking.current = true;

    (async () => {
      try {
        const { status: current } = await Location.getForegroundPermissionsAsync();
        let status = current;
        if (status === Location.PermissionStatus.UNDETERMINED) {
          status = (await Location.requestForegroundPermissionsAsync()).status;
        }
        if (status !== 'granted') return;

        // No system dialog asking to turn on Location Accuracy: nobody asked for
        // this check, and refusing it brings the app back to the foreground,
        // which would run the check and open the dialog again, endlessly.
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          mayShowUserSettingsDialog: false,
        });
        const [place] = await Location.reverseGeocodeAsync(pos.coords);
        const detectedName = (place?.city ?? place?.subregion ?? place?.district ?? '').trim();
        if (!detectedName) return;

        const lower = detectedName.toLowerCase();
        const match = cities.find((c) =>
          c.name.toLowerCase().includes(lower) || lower.includes(c.name.toLowerCase())
        );

        // Already browsing the detected city — nothing to offer.
        if (match && match.id === currentCityId) return;

        const placeKey = match ? match.id : `unmatched:${lower}`;
        if ((await AsyncStorage.getItem(PROMPTED_KEY)) === placeKey) return;
        // Remembered before it is shown, not when a button is pressed: the
        // alert does not hold this check up, so one that runs while it is open
        // (the city list refreshed, the app came back) would queue it again,
        // and closing it by tapping outside presses no button.
        await AsyncStorage.setItem(PROMPTED_KEY, placeKey);

        if (match) {
          Alert.alert(
            tr("שינוי מיקום"),
            tr("שלום! שמנו לב שאתה נמצא ב{{name}}. האם תרצה לראות את המידע עבור העיר הזו?", { name: match.name }),
            [
              { text: tr("לא תודה"), style: 'cancel' },
              { text: tr("כן, עדכן"), onPress: () => switchCity(match.id) },
            ],
          );
        } else {
          Alert.alert(
            tr("שירות עדיין לא זמין"),
            tr("שלום! שמנו לב שאתה נמצא ב{{detectedName}}. לצערנו השירות עדיין לא זמין ב{{detectedName_}}.", { detectedName, detectedName_: detectedName }),
            [{ text: tr("הבנתי") }],
          );
        }
      } catch {
        // Fail silently — this is a nice-to-have, never a hard requirement.
      } finally {
        checking.current = false;
      }
    })();
  }, [foregroundTick, cities, currentCityId, isDemo, switchCity]);

  return null;
}
