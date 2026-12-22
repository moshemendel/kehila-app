import React, { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, Text } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useCityId } from '../hooks/useCityId';
import { useCity } from '../hooks/useCity';
import { useZmanimSettings } from '../context/ZmanimSettingsContext';
import AppLoadingScreen, { useSplashHold } from '../components/AppLoadingScreen';
import { useShabbatLock } from '../hooks/useShabbatLock';
import ShabbatClosedScreen from '../screens/ShabbatClosedScreen';
import CompleteCityScreen from '../screens/auth/CompleteCityScreen';
import CityGpsPrompt from '../components/CityGpsPrompt';
import GuestCityBootstrap from '../components/GuestCityBootstrap';
import { useFirstRunAuthPrompt } from '../hooks/useFirstRunAuthPrompt';
import { useInviteLinks } from '../hooks/useInviteLinks';
import { useSynagogueLinks } from '../hooks/useSynagogueLinks';
import InviteScreen from '../screens/auth/InviteScreen';
import CreateInviteScreen from '../screens/admin/CreateInviteScreen';
import AuthNavigator from './AuthNavigator';
import MainTabNavigator from './MainTabNavigator';
import SynagogueDetailScreen  from '../screens/main/SynagogueDetailScreen';
import BusinessDetailScreen from '../screens/main/BusinessDetailScreen';
import MikvehDetailScreen         from '../screens/main/MikvehDetailScreen';
import AppointmentBookingScreen   from '../screens/main/AppointmentBookingScreen';
import KashrutUpdatesScreen        from '../screens/main/KashrutUpdatesScreen';
import EventDetailScreen           from '../screens/main/EventDetailScreen';
import MyEventsScreen              from '../screens/main/MyEventsScreen';
import ManageSynagogueScreen      from '../screens/admin/ManageSynagogueScreen';
import ManageCommunityScreen      from '../screens/admin/ManageCommunityScreen';
import ManageChargesScreen        from '../screens/admin/ManageChargesScreen';
import ManageMemorialsScreen      from '../screens/admin/ManageMemorialsScreen';
import ManageBoardItemsScreen     from '../screens/admin/ManageBoardItemsScreen';
import ManageExpensesScreen      from '../screens/admin/ManageExpensesScreen';
import ManageAppointmentsScreen   from '../screens/admin/ManageAppointmentsScreen';
import ManageBusinessScreen from '../screens/admin/ManageBusinessScreen';
import ManageKosherScreen     from '../screens/admin/ManageKosherScreen';
import TaharaRabbisScreen     from '../screens/main/TaharaRabbisScreen';
import ManageTaharaRabbisScreen from '../screens/admin/ManageTaharaRabbisScreen';
import ShutScreen             from '../screens/main/ShutScreen';
import AskQuestionScreen      from '../screens/main/AskQuestionScreen';
import HalachaQuestionScreen  from '../screens/main/HalachaQuestionScreen';
import ShutInboxScreen        from '../screens/admin/ShutInboxScreen';
import ManageShutScreen       from '../screens/admin/ManageShutScreen';
import ShutEntryScreen        from '../screens/main/ShutEntryScreen';
import PublishShutScreen      from '../screens/admin/PublishShutScreen';
import ManageMikvehScreen     from '../screens/admin/ManageMikvehScreen';
import ManageEventsScreen     from '../screens/admin/ManageEventsScreen';
import UserManagementScreen   from '../screens/admin/UserManagementScreen';
import ManageEruvScreen       from '../screens/admin/ManageEruvScreen';
import ManageReportsScreen     from '../screens/admin/ManageReportsScreen';
import ManageCitiesScreen     from '../screens/admin/ManageCitiesScreen';
import ManageZmanimScreen     from '../screens/admin/ManageZmanimScreen';
import ManageGemachScreen     from '../screens/admin/ManageGemachScreen';
import ManageShivaScreen      from '../screens/admin/ManageShivaScreen';
import ZmanimSettingsScreen   from '../screens/main/ZmanimSettingsScreen';
import GemachSubmitScreen     from '../screens/main/GemachSubmitScreen';
import MourningStudyScreen    from '../screens/main/MourningStudyScreen';
import HanukkahScreen         from '../screens/main/HanukkahScreen';
import OmerScreen             from '../screens/main/OmerScreen';
import BrachotScreen          from '../screens/main/BrachotScreen';
import { MourningSectionScreen } from '../screens/main/MourningScreen';
import ShivaNoticesScreen from '../screens/main/ShivaNoticesScreen';
import { MarriageSectionScreen } from '../screens/main/MarriageScreen';
import { LifeCycleTopicScreen } from '../screens/main/LifeCycleScreen';
import BritYitzchakScreen from '../screens/main/BritYitzchakScreen';
import ChanukatHabayitScreen from '../screens/main/ChanukatHabayitScreen';
import EruvScreen             from '../screens/main/EruvScreen';
import ShabbatGoyScreen, { ShabbatGoySubmitScreen } from '../screens/main/ShabbatGoyScreen';
import ManageShabbatGoyScreen from '../screens/admin/ManageShabbatGoyScreen';
import DeleteAccountScreen   from '../screens/main/DeleteAccountScreen';
import ProfileAccountScreen       from '../screens/main/ProfileAccountScreen';
import ProfileNotificationsScreen from '../screens/main/ProfileNotificationsScreen';
import ProfileManageScreen        from '../screens/main/ProfileManageScreen';
import ProfilePreferencesScreen   from '../screens/main/ProfilePreferencesScreen';
import AboutScreen           from '../screens/main/AboutScreen';
import { Colors } from '../utils/theme';
import { SHOW_DEV_TOOLS } from '../utils/devTools';
import { mark } from '../utils/startupTrace';
import { tr } from '../i18n/tr';

const Root = createNativeStackNavigator();

/**
 * A screen's header wears its section's colour.
 *
 * Every section already has one — the management rows in ProfileScreen and the
 * cards in each list have used them all along — so a blue bar over a green
 * kashrut screen was the odd part, not the coloured ones. The header is the
 * largest block of colour on the screen, which makes it the cheapest way to say
 * where you are before a word is read.
 *
 * Not every accent survives being a background. White on the ceremonial gold
 * measures 2.92:1, under even the 3:1 allowed for large text, so the eruv and
 * gemach headers use the deepened pair added alongside them in theme.ts rather
 * than the accent itself.
 */
const HEADER = {
  headerTintColor: Colors.white,
  headerTitleStyle: { fontWeight: '700' as const },
  get headerBackTitle() { return tr("חזור"); },
  headerStyle: { backgroundColor: Colors.primary },
};
const header = (backgroundColor: string) => ({ ...HEADER, headerStyle: { backgroundColor } });

// Login/Register presented as an on-demand modal. Auto-dismisses itself the
// moment the user becomes authenticated (or enters demo), so the caller never
// has to manage closing it.
function AuthGate({ navigation, route }: any) {
  const { firebaseUser, isGuest, isDemo } = useAuth();
  useEffect(() => {
    // A guest already has an (anonymous) firebaseUser, so this must also check
    // !isGuest — otherwise the modal would auto-dismiss itself the instant it
    // opens, before the guest ever gets to see the login form.
    if ((firebaseUser && !isGuest) || isDemo) {
      // A guest who was blocked mid-flow (e.g. booking a mikveh appointment,
      // adding a gemach) expects to land back where they were, not on Home —
      // the caller passes returnTo/returnParams for that. Everyone else lands
      // on Home rather than back where they opened this from, which for the
      // usual entry point (Profile's "התחבר") would be a settings screen.
      //
      // STATED AS THE RESULTING STACK, not as a move from the current one.
      // This was navigate('MainTabs', { screen: 'Home' }), and it did not close
      // the modal: passing a nested `screen` param dispatches into the tab
      // navigator underneath, which is already mounted, so the child handled it
      // and the parent stack was never touched. Signing in left the login form
      // sitting on top of a screen that had quietly logged you in — pressing
      // back revealed the account, fully signed in, behind it.
      //
      // reset says what should be true afterwards, so there is no current state
      // for it to be wrong about: opened as a modal over the tabs, opened as the
      // first screen on a fresh install, or opened to unblock a guest mid-flow.
      const { returnTo, returnParams } = route.params ?? {};
      navigation.reset(returnTo
        // Blocked mid-flow: land on what they were trying to do, with the tabs
        // behind it so back goes home rather than to a login form.
        ? { index: 1, routes: [{ name: 'MainTabs' }, { name: returnTo, params: returnParams }] }
        : { index: 0, routes: [{ name: 'MainTabs', params: { screen: 'Home' } }] });
    }
  }, [firebaseUser, isGuest, isDemo, navigation, route.params]);
  return <AuthNavigator />;
}

export default function RootNavigator() {
  const { loading, appUser, isGuest, isDemo } = useAuth();
  const { bottom } = useSafeAreaInsets();

  // Shabbat / Yom Tov lock — closes the whole app from candle-lighting until tzeit.
  const cityId       = useCityId();
  const { city }     = useCity(cityId);
  // The lock closes and reopens the app for the whole city, so it follows the
  // city's method (its Shabbat exit included), not one resident's preference.
  const { citySettings } = useZmanimSettings();
  const lock         = useShabbatLock(city, citySettings);
  const [devBypass, setDevBypass] = useState(false);
  // There was previously no way to test "does the lock screen engage/look
  // right" without waiting for an actual real candle-lighting moment (or
  // fiddling with the device's system clock) — this forces it on for
  // preview, same dev-only gating as the bypass button below.
  const [devForceLock, setDevForceLock] = useState(false);
  const isLocked = (lock.locked || devForceLock) && !devBypass;

  // Both before the early returns below — a hook skipped on one render and
  // reached on the next is exactly the "rendered more hooks" crash
  // SynagogueDetailScreen hit.
  //
  // The splash is held for firstRun.pending as well as for auth. The read is a
  // few milliseconds against a splash that stays up for at least nine hundred,
  // so it costs nothing — but it decides which screen the navigator mounts
  // first, and that decision has to be settled before the navigator exists.
  const firstRun = useFirstRunAuthPrompt({
    ready: !loading,
    signedIn: isDemo || (!!appUser && !isGuest),
  });
  const showSplash = useSplashHold(loading || firstRun.pending);
  // Invitation links (kehila://invite/<token>): see the hook for the flow.
  useInviteLinks(!showSplash);
  // A synagogue's barcode (https://kehila-app.com/s/<id>).
  useSynagogueLinks(!showSplash);

  if (showSplash) return <AppLoadingScreen />;
  mark('splash cleared — first real screen');

  // A brand-new account created without a city (currently only reachable via
  // Google sign-in, which has no city-collection step of its own) must pick
  // one before anything else — ahead of the Shabbat lock too, since that's
  // itself computed from a city and meaningless without one yet.
  if (appUser && !isGuest && !isDemo && !appUser.cityId) {
    return <CompleteCityScreen />;
  }

  // Hard lock for everyone on Shabbat / Yom Tov. The bypass is only ever wired
  // in development builds — in production there is no way in. See devTools.ts.
  if (isLocked) {
    return (
      <ShabbatClosedScreen
        title={lock.locked ? (lock.title ?? tr("שבת שלום")) : tr("שבת שלום (בדיקה)")}
        kind={lock.kind}
        parasha={lock.parasha}
        reopenAt={lock.reopenAt}
        onDevBypass={SHOW_DEV_TOOLS ? () => setDevBypass(true) : undefined}
      />
    );
  }

  // Still no login wall — the app opens in guest mode (מצב אורח) and stays
  // usable there. FirstRunAuthPrompt only puts the choice once, on the first
  // launch after install, because landing straight in guest mode means nobody
  // is ever asked. Login also stays reachable on demand via the "Auth" modal
  // (from Profile or a contextual prompt).
  const stackContentStyle = { paddingBottom: bottom };

  return (
    <>
    <GuestCityBootstrap />
    <CityGpsPrompt />
    {SHOW_DEV_TOOLS && (
      <TouchableOpacity
        style={styles.devLockBtn}
        onPress={() => setDevForceLock(true)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Text style={styles.devLockBtnTxt}>🕯️</Text>
      </TouchableOpacity>
    )}
    {/*
      On the first launch after install the login screen is the navigator's
      FIRST screen, not a modal pushed onto it.

      It used to be the modal. That meant MainTabs — the initial route — had to
      mount and paint before anything could be navigated to, so the home screen
      appeared for a beat and the login modal then slid up over it. Making it
      the initial route is the only way the home screen genuinely does not
      render: there is nothing underneath to see.
    */}
    <Root.Navigator
      initialRouteName={firstRun.owed ? 'Auth' : 'MainTabs'}
      screenOptions={{ animation: 'slide_from_right' }}
    >
      {/* Main tabs — tab bar handles its own safe area */}
      <Root.Screen
        name="MainTabs"
        component={MainTabNavigator}
        options={{ headerShown: false }}
      />

      {/* Auth (login / register) — an on-demand modal for guests, except on the
          first launch after install, where it is the screen the app opens on.
          A modal presentation is about appearing over something; as the first
          screen there is nothing to appear over, so it is a plain card. */}
      <Root.Screen
        name="Auth"
        component={AuthGate}
        options={{
          headerShown: false,
          presentation: firstRun.owed ? 'card' : 'modal',
        }}
      />

      {/* Invitation landing — opened by a role-invite link */}
      <Root.Screen
        name="Invite"
        component={InviteScreen}
        options={{ headerShown: false }}
      />

      {/* Synagogue detail */}
      <Root.Screen
        name="SynagogueDetail"
        component={SynagogueDetailScreen}
        options={{ ...header(Colors.primary), title: tr("בית הכנסת"), contentStyle: stackContentStyle }}
      />

      {/* These two ran without the stack header, floating their own report and
          edit controls over the cover instead. That left them with no way back:
          nothing in either screen called goBack, so leaving depended entirely
          on the Android system button — and on iOS, on knowing the edge swipe.
          They now carry the same header as SynagogueDetail, which is also where
          the app puts a listing's actions everywhere else. */}
      <Root.Screen
        name="BusinessDetail"
        component={BusinessDetailScreen}
        options={{ ...header(Colors.kosher), title: tr("בית עסק"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="MikvehDetail"
        component={MikvehDetailScreen}
        options={{ ...header(Colors.mikveh), title: tr("מקווה"), contentStyle: stackContentStyle }}
      />

      <Root.Screen
        name="TaharaRabbis"
        component={TaharaRabbisScreen}
        options={{ ...header(Colors.mikveh), title: tr("מורי הוראה"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="HalachaRabbis"
        component={TaharaRabbisScreen}
        initialParams={{ list: 'halacha' }}
        options={{ ...header(Colors.primary), title: tr("שאלות בהלכה"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="Shut"
        component={ShutScreen}
        options={{ ...header(Colors.primary), title: tr("שו\"ת – שאלות ותשובות"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="AskQuestion"
        component={AskQuestionScreen}
        options={{ ...header(Colors.primary), title: tr("שאלה לרב"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="HalachaQuestion"
        component={HalachaQuestionScreen}
        options={{ ...header(Colors.primary), title: tr("שאלה בהלכה"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ShutEntry"
        component={ShutEntryScreen}
        options={{ ...header(Colors.primary), title: tr("שו\"ת"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="PublishShut"
        component={PublishShutScreen}
        options={{ ...header(Colors.primary), title: tr("פרסום במאגר השו\"ת"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ShutInbox"
        component={ShutInboxScreen}
        options={{ ...header(Colors.primary), title: tr("תיבת השאלות"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageShut"
        component={ManageShutScreen}
        options={{ ...header(Colors.primary), title: tr("הגדרות מדור השו\"ת"), contentStyle: stackContentStyle }}
      />

      {/* Appointment booking — user-facing slot picker */}
      <Root.Screen
        name="AppointmentBooking"
        component={AppointmentBookingScreen}
        options={{ ...header(Colors.mikveh), title: tr("קביעת תור"), contentStyle: { paddingBottom: 0 } }}
      />

      {/* Kashrut updates feed */}
      <Root.Screen
        name="KashrutUpdates"
        component={KashrutUpdatesScreen}
        options={{ ...header(Colors.kosher), title: tr("עדכוני כשרות"), contentStyle: stackContentStyle }}
      />

      {/* Event detail */}
      <Root.Screen
        name="EventDetail"
        component={EventDetailScreen}
        options={{ headerShown: false }}
      />

      {/* Starred events + synagogue-announcement reminders, merged */}
      <Root.Screen
        name="MyEvents"
        component={MyEventsScreen}
        options={{ ...header(Colors.events), title: tr("האירועים שלי"), contentStyle: stackContentStyle }}
      />

      {/* Selichot lives in the tab navigator, not here: as a root-stack screen
          it covered the bottom bar, so there was no way back to the rest of the
          app except the header arrow. It is season-gated inside MainTabNavigator
          rather than registered conditionally, so navigate('Selichot') always
          resolves. */}

      {/* Admin screens */}
      <Root.Screen
        name="ManageSynagogue"
        component={ManageSynagogueScreen}
        options={{ ...header(Colors.primary), title: tr("ניהול בית כנסת"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageCharges"
        component={ManageChargesScreen}
        options={{ ...header(Colors.primary), title: 'עליות ונדרים', contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageExpenses"
        component={ManageExpensesScreen}
        options={{ ...header(Colors.primary), title: 'הוצאות', contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageMemorials"
        component={ManageMemorialsScreen}
        options={{ ...header(Colors.primary), title: 'אזכרות', contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageBoardItems"
        component={ManageBoardItemsScreen}
        options={{ ...header(Colors.primary), title: 'שמחות והקדשות', contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageCommunity"
        component={ManageCommunityScreen}
        options={{ ...header(Colors.primary), title: 'ניהול בית הכנסת', contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageBusiness"
        component={ManageBusinessScreen}
        options={{ ...header(Colors.kosher), title: tr("ניהול בתי עסק"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageKosher"
        component={ManageKosherScreen}
        options={{ ...header(Colors.kosher), title: tr("ניהול כשרות"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageMikveh"
        component={ManageMikvehScreen}
        options={{ ...header(Colors.mikveh), title: tr("ניהול מקוואות"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageTaharaRabbis"
        component={ManageTaharaRabbisScreen}
        options={{ ...header(Colors.mikveh), title: 'מורי הוראה', contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageHalachaRabbis"
        component={ManageTaharaRabbisScreen}
        initialParams={{ list: 'halacha' }}
        options={{ ...header(Colors.primary), title: 'רבנים לשאלות בהלכה', contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageAppointments"
        component={ManageAppointmentsScreen}
        options={{ ...header(Colors.mikveh), title: tr("ניהול תורים"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageEvents"
        component={ManageEventsScreen}
        options={{ ...header(Colors.events), title: tr("ניהול אירועים"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="UserManagement"
        component={UserManagementScreen}
        options={{ ...header(Colors.danger), title: tr("ניהול משתמשים"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="CreateInvite"
        component={CreateInviteScreen}
        options={{ ...header(Colors.danger), title: 'הזמנת בעלי תפקידים', contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageEruv"
        component={ManageEruvScreen}
        options={{ ...header(Colors.goldDeep), title: tr("ניהול עירוב"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageCities"
        component={ManageCitiesScreen}
        options={{ ...header(Colors.primary), title: tr("ניהול ערים"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageZmanim"
        component={ManageZmanimScreen}
        options={{ ...header(Colors.primary), title: tr("ניהול זמני העיר"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageReports"
        component={ManageReportsScreen}
        options={{ ...header(Colors.danger), title: tr("דיווחים על מידע שגוי"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageShiva"
        component={ManageShivaScreen}
        options={{ ...header(Colors.primary), title: tr("מודעות אבל"), contentStyle: stackContentStyle }}
      />
      <Root.Screen
        name="ManageGemach"
        component={ManageGemachScreen}
        options={{ ...header(Colors.gemachDeep), title: tr("ניהול גמ\"חים"), contentStyle: stackContentStyle }}
      />

      {/* Zmanim settings — city + method selection */}
      <Root.Screen
        name="ZmanimSettings"
        component={ZmanimSettingsScreen}
        options={{ headerShown: false }}
      />

      {/* Gemach submission form */}
      <Root.Screen
        name="GemachSubmit"
        component={GemachSubmitScreen}
        options={{ headerShown: false }}
      />

      {/* Study for the elevation of a soul — psalms and Mishnayot by the name */}
      <Root.Screen
        name="MourningStudy"
        component={MourningStudyScreen}
        options={{ headerShown: false }}
      />

      {/* Hanukkah — candle lighting, prayers and customs, by nusach */}
      <Root.Screen
        name="Hanukkah"
        component={HanukkahScreen}
        options={{ headerShown: false }}
      />

      {/* One button of the mourning and marriage grids */}
      <Root.Screen
        name="MourningSection"
        component={MourningSectionScreen}
        options={{ headerShown: false }}
      />
      <Root.Screen name="ShivaNotices" component={ShivaNoticesScreen} options={{ headerShown: false }} />
      <Root.Screen
        name="MarriageSection"
        component={MarriageSectionScreen}
        options={{ headerShown: false }}
      />
      <Root.Screen name="LifeCycleTopic" component={LifeCycleTopicScreen} options={{ headerShown: false }} />
      <Root.Screen name="BritYitzchak" component={BritYitzchakScreen} options={{ headerShown: false }} />
      <Root.Screen name="ChanukatHabayit" component={ChanukatHabayitScreen} options={{ headerShown: false }} />

      {/* Behind the Shabbat grid: the eruv, and the list of Shabbat helpers */}
      <Root.Screen name="EruvMap" component={EruvScreen} options={{ headerShown: false }} />
      <Root.Screen name="ShabbatGoy" component={ShabbatGoyScreen} options={{ headerShown: false }} />
      <Root.Screen name="ShabbatGoySubmit" component={ShabbatGoySubmitScreen} options={{ headerShown: false }} />
      <Root.Screen
        name="ManageShabbatGoy"
        component={ManageShabbatGoyScreen}
        options={{ ...header(Colors.goldDeep), title: tr("ניהול גוי של שבת"), contentStyle: stackContentStyle }}
      />

      <Root.Screen name="Omer" component={OmerScreen} options={{ headerShown: false }} />

      {/* Blessings and prayers — Birkat HaMazon, short blessings, Tefilat HaDerech… */}
      <Root.Screen
        name="Brachot"
        component={BrachotScreen}
        options={{ headerShown: false }}
      />

      {/* The three places the profile leads to */}
      <Root.Screen name="ProfileAccount"       component={ProfileAccountScreen}       options={{ headerShown: false, contentStyle: stackContentStyle }} />
      <Root.Screen name="ProfileNotifications" component={ProfileNotificationsScreen} options={{ headerShown: false, contentStyle: stackContentStyle }} />
      <Root.Screen name="ProfileManage"        component={ProfileManageScreen}        options={{ headerShown: false, contentStyle: stackContentStyle }} />
      <Root.Screen name="ProfilePreferences"   component={ProfilePreferencesScreen}   options={{ headerShown: false, contentStyle: stackContentStyle }} />

      {/* About — version, contact, credits */}
      <Root.Screen
        name="About"
        component={AboutScreen}
        options={{ headerShown: false, contentStyle: stackContentStyle }}
      />

      {/* Account deletion — required in-app by Play for any app with sign-up */}
      <Root.Screen
        name="DeleteAccount"
        component={DeleteAccountScreen}
        options={{ headerShown: false, contentStyle: stackContentStyle }}
      />
    </Root.Navigator>
    </>
  );
}

const styles = StyleSheet.create({
  // __DEV__-only — lets a developer preview the Shabbat lock screen without
  // waiting for a real candle-lighting moment. Never renders in a real build.
  devLockBtn: {
    position: 'absolute', top: 50, left: 8, zIndex: 999,
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center', justifyContent: 'center',
  },
  devLockBtnTxt: { fontSize: 16 },
});
