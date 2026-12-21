import { createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';

// Untyped on purpose: screens arrive as strings from notification payloads.
export const navigationRef = createNavigationContainerRef<ParamListBase>();

const TAB_SCREENS = new Set([
  'Home', 'Synagogues', 'PrayerTimes', 'Zmanim',
  'Businesses', 'Mikveh', 'Events', 'Gemach', 'Profile',
]);

/**
 * Navigate to a screen from a notification data payload.
 * Tab screens are wrapped through MainTabs so the tab bar is correct.
 * Stack screens (EventDetail, KashrutUpdates, …) push directly.
 */
export function navigateFromNotification(
  screen: string,
  params?: Record<string, unknown>,
): void {
  if (!navigationRef.isReady()) return;
  // Eruv alerts name the tab the eruv used to be; it now sits behind Shabbat.
  if (screen === 'Eruv') screen = 'EruvMap';
  if (TAB_SCREENS.has(screen)) {
    navigationRef.navigate('MainTabs', { screen, params });
  } else {
    navigationRef.navigate(screen, params);
  }
}
