import React from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabBarProps }   from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets }         from 'react-native-safe-area-context';

import HomeScreen        from '../screens/main/HomeScreen';
import SynagoguesScreen  from '../screens/main/SynagoguesScreen';
import PrayerTimesScreen from '../screens/main/PrayerTimesScreen';
import ZmanimScreen      from '../screens/main/ZmanimScreen';
import BusinessesScreen from '../screens/main/BusinessesScreen';
import MikvehScreen      from '../screens/main/MikvehScreen';
import EventsScreen      from '../screens/main/EventsScreen';
import ProfileScreen     from '../screens/main/ProfileScreen';
import ShabbatScreen     from '../screens/main/ShabbatScreen';
import GemachScreen      from '../screens/main/GemachScreen';
import MourningScreen    from '../screens/main/MourningScreen';
import SearchScreen      from '../screens/main/SearchScreen';
import SelichotScreen    from '../screens/main/SelichotScreen';
import ShiurimScreen     from '../screens/main/ShiurimScreen';
import LifeCycleScreen   from '../screens/main/LifeCycleScreen';

import { MainTabParamList }                 from '../types';
import { Colors }                           from '../utils/theme';
import PrayerNotificationScheduler          from '../components/PrayerNotificationScheduler';
import { useManagerAlertsFeed }             from '../context/ManagerAlertsContext';
import { useAppIconBadge }                  from '../hooks/useAppIconBadge';
import ComingSoonScreen from '../components/ComingSoon';
import { mark } from '../utils/startupTrace';
import { useModules, isOffered, isComingSoon, MODULE_INFO, ModuleKey } from '../utils/modules';

/**
 * Stands in for any tab a city is holding back, using that module's own copy.
 * One component rather than one per section: the only difference between them
 * is the text, and the text belongs beside the module list.
 */
function heldBack(key: ModuleKey) {
  const info = MODULE_INFO[key];
  return () => (
    <ComingSoonScreen
      title={info?.title ?? ''}
      description={info?.description ?? ''}
      icon={info?.icon ?? 'time-outline'}
      color={info?.color ?? Colors.primary}
    />
  );
}

type TabName = keyof MainTabParamList;

/** The optional sections, paired with what renders them. */
const SECTION_TABS: { name: ModuleKey; screen: React.ComponentType<any> }[] = [
  { name: 'Synagogues',  screen: SynagoguesScreen },
  { name: 'PrayerTimes', screen: PrayerTimesScreen },
  { name: 'Zmanim',      screen: ZmanimScreen },
  { name: 'Businesses',  screen: BusinessesScreen },
  { name: 'Mikveh',      screen: MikvehScreen },
  { name: 'Events',      screen: EventsScreen },
  // The keys are older than the sections: Eruv is now all of Shabbat, and
  // Marriage the whole life cycle. Cities are configured by these keys.
  { name: 'Eruv',        screen: ShabbatScreen },
  { name: 'Gemach',      screen: GemachScreen },
  { name: 'Cemeteries',  screen: MourningScreen },
  { name: 'Selichot',    screen: SelichotScreen },
  { name: 'Shiurim',     screen: ShiurimScreen },
  { name: 'Marriage',    screen: LifeCycleScreen },
];

const Tab = createBottomTabNavigator<MainTabParamList>();

/**
 * There is no tab bar: the home screen is the hub, and every other tab has a
 * back arrow. The navigator is kept for what it gives — screens that stay
 * mounted — and in the bar's place only the system navigation inset is left
 * clear. Home does that itself.
 */
function BottomInset({ state }: BottomTabBarProps) {
  const { bottom } = useSafeAreaInsets();
  if (state.routes[state.index].name === 'Home') return null;
  return <View style={{ height: bottom, backgroundColor: Colors.background }} />;
}

// ─── Navigator ──────────────────────────────────────────────────
export default function MainTabNavigator() {
  const modules = useModules();
  // The count of what is waiting for a manager, on the OS app icon. Set locally
  // (no push needed), so it reflects what was true the last time the app was open.
  useAppIconBadge(useManagerAlertsFeed().total);
  // Traced because "did the home screen appear before the login screen on a
  // fresh install" is the exact question that was answered wrongly twice by
  // reasoning about it. On a first run this line must not appear at all before
  // the login screen — see useFirstRunAuthPrompt.
  mark('main tabs mounted');
  return (
    <>
      <PrayerNotificationScheduler />
      <Tab.Navigator
        screenOptions={{ headerShown: false }}
        // Back retraces the way taken: home → search → a section → search.
        backBehavior="history"
        tabBar={(props) => <BottomInset {...props} />}
      >
        {/* Home, Search and Profile are the app itself and are never optional.
            The rest are registered only when the city offers them, and a module
            held back gets the placeholder in place of its screen — the tab
            stays, so the entry point is where people expect it. */}
        <Tab.Screen name="Home"        component={HomeScreen} />
        <Tab.Screen name="Search"      component={SearchScreen} />
        {SECTION_TABS.map(({ name, screen }) =>
          isOffered(modules, name) ? (
            <Tab.Screen
              key={name}
              name={name as TabName}
              component={isComingSoon(modules, name) ? heldBack(name) : screen}
            />
          ) : null,
        )}
        <Tab.Screen name="Profile"     component={ProfileScreen} />
      </Tab.Navigator>
    </>
  );
}
