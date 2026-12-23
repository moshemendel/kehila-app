import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useAnalyticsTrack } from '../../services/analytics';
import { useTranslation } from 'react-i18next';
import i18n, { dateLocale, currentLang } from '../../i18n';
import {
  View, Text, Image, ScrollView, StyleSheet,
  TouchableOpacity, RefreshControl, TextInput, Animated, Easing, Keyboard, I18nManager,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Rendered from vector source to PNG at build time — react-native-svg's SVGO
// pipeline was silently corrupting these auto-vectorized, hundreds-of-path
// icons (verified: portrait-aspect icons like Prayers/Mikvahs rendered as
// unrecognizable clipped fragments), so these ship as raster images instead.

import { useAuth }           from '../../context/AuthContext';
import { useCityId }         from '../../hooks/useCityId';
import { usePreferences }    from '../../context/PreferencesContext';
import { useTodayZmanim }    from '../../hooks/useTodayZmanim';
import { useProfileAttention } from '../../hooks/useProfileAttention';
import { isSelichotWindowOpen } from '../../utils/selichot';
import { collectSelichot } from '../../utils/selichotSlots';
import { useCity }           from '../../hooks/useCity';
import { shutOpenFor, useShutConfig } from '../../hooks/useShutConfig';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useEventsFeed }     from '../../context/EventsContext';
import { useSynagogueEventReminders } from '../../context/SynagogueEventRemindersContext';
import { useSynagogueZmanim } from '../../hooks/useSynagogueZmanim';
import { useAppForegroundTick } from '../../hooks/useAppForegroundTick';
import { useZmanimSettings } from '../../context/ZmanimSettingsContext';
import { useKashrutUpdates } from '../../context/KashrutUpdatesContext';
import { useEruvStatus }     from '../../hooks/useEruv';

import { useHomeCards } from '../../hooks/useHomeCards';
import { HomeCardId, SEASONAL_PREF, isQuickCardId, isSeasonalCard } from '../../utils/homeCards';
import NextPrayerCard from '../../components/home/NextPrayerCard';
import FavoriteSynagoguesCard from '../../components/home/FavoriteSynagoguesCard';
import ShiurimCard from '../../components/home/ShiurimCard';
import ZmanimCard from '../../components/home/ZmanimCard';
import SiddurCard from '../../components/home/SiddurCard';
import CommunityAdminCard from '../../components/home/CommunityAdminCard';
import MyCommunitiesCard from '../../components/home/MyCommunitiesCard';
import HomeCardsSheet, { HomeCardsSheetTarget } from '../../components/home/HomeCardsSheet';
import TilePopup from '../../components/TilePopup';
import { shabbatTiles } from './ShabbatScreen';
import { formatHebrewDate }  from '../../utils/hebrewDate';
import { getJewishDayInfo, getUpcomingFast, getUpcomingYomTov } from '../../utils/jewishCalendar';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';
import { MODULE_ICONS, SEASONAL_ICONS } from '../../utils/moduleIcons';
import { avatarFor } from '../../utils/avatars';
import { MainTabParamList, City } from '../../types';
import { calcZmanim, minToStr } from '../../utils/zmanim';
import { withCityCandles } from '../../utils/zmanimProfile';
import { useModules, isOffered, isComingSoon, ModuleKey } from '../../utils/modules';
import { ComingSoonBadge } from '../../components/ComingSoon';
import EmailVerificationBanner from '../../components/EmailVerificationBanner';
import CityPicker from '../../components/CityPicker';
import CouncilLogo from '../../components/CouncilLogo';
import { resolveHeaderColors } from '../../utils/cityHeader';
import OmerCard from '../../components/OmerCard';
import HanukkahCard from '../../components/HanukkahCard';
import { fwdIcon } from '../../i18n';
import { tr } from '../../i18n/tr';

// ─────────────────────────────────────────────────────────────────
type Nav = BottomTabNavigationProp<MainTabParamList>;

// Quick-action items — rendered as a horizontal scroll row under the header
const QUICK_LINKS = [
  { icon: 'business-outline',      label: 'nav.synagogues',   tab: 'Synagogues'  as const, color: Colors.primary   },
  { icon: 'time-outline',          label: 'nav.prayerTimes', tab: 'PrayerTimes' as const, color: Colors.shacharit },
  { icon: 'book-outline',          label: 'nav.shiurim',     tab: 'Shiurim'     as const, color: Colors.events   },
  { icon: 'sunny-outline',         label: 'nav.zmanim',       tab: 'Zmanim'      as const, color: Colors.gold      },
  { icon: 'restaurant-outline',    label: 'nav.kashrut',       tab: 'Businesses' as const, color: Colors.kosher    },
  { icon: 'water-outline',         label: 'nav.mikveh',        tab: 'Mikveh'      as const, color: Colors.mikveh   },
  { icon: 'calendar-outline',      label: 'nav.events',      tab: 'Events'      as const, color: Colors.events   },
  { icon: 'shield-outline',        label: 'nav.eruv',         tab: 'Eruv'        as const, color: Colors.gold     },
  { icon: 'gift-outline',          label: 'nav.gemach',          tab: 'Gemach'      as const, color: '#B06B3A'        },
  { icon: 'heart-outline',         label: 'nav.marriage',       tab: 'Marriage'    as const, color: Colors.marriage },
  { icon: 'flower-outline',        label: 'nav.mourning',       tab: 'Cemeteries'  as const, color: Colors.cemetery  },
  // Listed in season only; there is no other way to it without the home card.
  { icon: 'moon-outline',          label: 'nav.selichot',      tab: 'Selichot'    as const, color: Colors.gold     },
  // Not a city section: a screen of the root stack, offered everywhere.
  { icon: 'reader-outline',        label: 'nav.brachot',        tab: 'Brachot'     as const, color: Colors.primary   },
  // A root-stack screen too, shown where the city switched the שו"ת section on.
  { icon: 'chatbubbles-outline',   label: 'nav.shut',           tab: 'Shut'        as const, color: Colors.primary   },
];

// ── Live countdown helpers ────────────────────────────────────────────────────

function cityNowMin(tz: string): number {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(now);
    const h = Number(parts.find(p => p.type === 'hour')?.value ?? '0');
    const m = Number(parts.find(p => p.type === 'minute')?.value ?? '0');
    return (h % 24) * 60 + m;
  } catch {
    return new Date().getHours() * 60 + new Date().getMinutes();
  }
}

function fmtCountdown(diffMin: number): string {
  if (diffMin <= 0) return '';
  if (diffMin < 60) return i18n.t('home.minutes', { n: diffMin });
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? i18n.t('home.hoursMinutes', { h, m }) : i18n.t('home.hours', { h });
}

// ─────────────────────────────────────────────────────────────────
export default function HomeScreen() {
  const { t } = useTranslation();
  const needsAttention = useProfileAttention();
  // The quick row turns into a search line while this is set.
  const [searchText, setSearchText] = useState<string | null>(null);
  // 0 = the buttons row, 1 = the search field. Width cannot run on the native driver.
  const searchAnim = useRef(new Animated.Value(0)).current;
  const [quickWidth, setQuickWidth] = useState(0);
  // 0 = the one scrolling row, 1 = every button laid out at once. Pulled down
  // by the handle under the row; the height cannot run on the native driver.
  const gridAnim = useRef(new Animated.Value(0)).current;
  const [gridOpen, setGridOpen] = useState(false);
  const [rowH, setRowH] = useState(0);
  const [gridH, setGridH] = useState(0);
  // A finger on the row: Android's pull-to-refresh is a native layer around the
  // page and would take the pull before the row's pan, so it is off meanwhile.
  const [rowTouched, setRowTouched] = useState(false);
  useAnalyticsTrack('home');
  const { appUser, isGuest, refreshUser, switchCity }  = useAuth();
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const navigation   = useNavigation<Nav>();
  const cityId       = useCityId();
  const { prefs }    = usePreferences();
  const { top, bottom } = useSafeAreaInsets();

  const { city, refetch: refetchCity }    = useCity(cityId);
  const shutConfig = useShutConfig();
  const { synagogues }                    = useSynagoguesFeed();
  const { events, unreadCount, isRead, favoriteEvents } = useEventsFeed();
  const { remindedEvents } = useSynagogueEventReminders();
  const myEventsCount = favoriteEvents.length + remindedEvents.length;
  const zmanimFor                          = useSynagogueZmanim(cityId);

  // ── Selichot ────────────────────────────────────────────────────────────────
  // Only appears in season AND only when shuls have actually published times —
  // an empty card during Elul would be worse than no card.
  const selichotNights = useMemo(
    () => collectSelichot(synagogues, zmanimFor, null),
    [synagogues, zmanimFor],
  );
  const nextSelichot = selichotNights[0] ?? null;
  const { settings: personalSettings, citySettings } = useZmanimSettings();
  // The method is the resident's; the candle-lighting minutes are the city's custom.
  const zmanimSettings = React.useMemo(() => withCityCandles(personalSettings, citySettings), [personalSettings, citySettings]);
  const modules                            = useModules();
  // Forces the date-derived widgets below (Shabbat/Yom Tov/fast/Hebrew-date cards)
  // to recompute when the app returns to the foreground — otherwise each one's
  // new Date() is only ever evaluated once at first mount for the whole session.
  const foregroundTick                     = useAppForegroundTick();

  const { count: kashrutCount, totalCount: kashrutTotal, hasDowngrade } = useKashrutUpdates();
  const { status: eruvStatus } = useEruvStatus(cityId, false);
  // Only unread alerts drive the red badge / red banners
  const unreadAlerts = events.filter((e) => e.isAlert && !isRead(e.id));

  // ── Live 30-second tick (drives countdowns) ─────────────────────
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  // ── Pull-to-refresh ──────────────────────────────────────────────
  // Most of this screen's data (synagogues, events, kashrut updates, eruv
  // status) is already live via Firestore onSnapshot listeners — refreshing
  // those wouldn't do anything. `city` and the signed-in user's own doc are
  // the two pieces that are only fetched once, so those are what an admin
  // change (e.g. new city coordinates, a role change) would need a manual
  // refresh to pick up.
  const [refreshing, setRefreshing] = useState(false);
  async function onRefresh() {
    setRefreshing(true);
    const minDuration = new Promise((resolve) => setTimeout(resolve, 500));
    await Promise.all([refetchCity(), refreshUser(), minDuration]);
    setRefreshing(false);
  }

  // ── Shabbat times ───────────────────────────────────────────────
  const shabbatInfo = useMemo(() => {
    if (!city) return null;
    try {
      const today = new Date();
      let dow     = today.getDay(); // 0=Sun … 5=Fri, 6=Sat

      const calc = (d: Date) =>
        calcZmanim(
          d,
          city.latitude,
          city.longitude,
          zmanimSettings,
          city.timezone || 'Asia/Jerusalem',
          city.elevation ?? 0,
        );

      // Once Shabbat is out the card is about the next one.
      let shabbatOver = false;
      if (dow === 6) {
        const out = calc(today).tzetShabbat;
        shabbatOver = out > 0 && cityNowMin(city.timezone || 'Asia/Jerusalem') >= out;
      }

      // Find the upcoming (or current) Friday
      let daysTill: number;
      let fridayDate: Date;

      if (dow === 5) {
        daysTill   = 0;
        fridayDate = new Date(today);
      } else if (shabbatOver) {
        daysTill   = 6;
        fridayDate = new Date(today);
        fridayDate.setDate(today.getDate() + 6);
        dow        = 0; // shown like any weekday counting down
      } else if (dow === 6) {
        daysTill   = 0; // Shabbat right now — last Friday
        fridayDate = new Date(today);
        fridayDate.setDate(today.getDate() - 1);
      } else {
        daysTill   = (5 - dow + 7) % 7;
        fridayDate = new Date(today);
        fridayDate.setDate(today.getDate() + daysTill);
      }

      const fridayZ  = calc(fridayDate);
      // Minutes before sunset come from the method (city's, or the resident's
      // own): 20 and 40 unless it sets others.
      // Only a city that has the earlier minhag (Jerusalem) shows a second time.
      const candleEarly = fridayZ.candleLightingAlt > 0 ? minToStr(fridayZ.candleLightingAlt, false, 'down') : null;
      const candle20 = minToStr(fridayZ.candleLighting, false, 'down');

      const satDate = new Date(fridayDate);
      satDate.setDate(fridayDate.getDate() + 1);
      const satZ        = calc(satDate);
      const tzetShabbat = minToStr(satZ.tzetShabbat);     // צאת שבת
      const rabbeinuTam = minToStr(satZ.tzetRabbenuTam);  // רבינו תם — per the method's rule

      return { dow, daysTill, candleEarly, candle20, tzetShabbat, rabbeinuTam };
    } catch {
      return null;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, zmanimSettings, foregroundTick, tick]);

  // ── Yom Tov widget ──────────────────────────────────────────────
  const yomTovInfo = useMemo(() => {
    if (!city) return null;
    try {
      const upcoming = getUpcomingYomTov(new Date(), prefs.yomTovDays);
      if (!upcoming) return null;

      const tz = city.timezone || 'Asia/Jerusalem';
      const calc = (d: Date) =>
        calcZmanim(d, city.latitude, city.longitude, zmanimSettings, tz, city.elevation ?? 0);

      const { daysUntilYomTov, lastDayDate, name } = upcoming;
      const lastZ = calc(lastDayDate);

      let candleTime: string | null = null;
      if (daysUntilYomTov >= 1) {
        const erevDate = new Date();
        erevDate.setDate(erevDate.getDate() + daysUntilYomTov - 1);
        // Don't show a specific time when Erev is Shabbat — different halacha
        if (erevDate.getDay() !== 6) {
          const erevZ = calc(erevDate);
          candleTime = minToStr(erevZ.shkia - 18, false, 'down'); // 18 min before shkia
        }
      }

      return { name, daysUntilYomTov, candleTime, endTime: minToStr(lastZ.tzetHakochavim) };
    } catch {
      return null;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, zmanimSettings, foregroundTick, prefs.yomTovDays]);

  // ── Fast day info ────────────────────────────────────────────────
  const fastInfo = useMemo(() => {
    if (!city) return null;
    const lookAhead = prefs.fastDays ?? zmanimSettings.taanisLookAheadDays ?? 1;
    const upcoming = getUpcomingFast(new Date(), lookAhead);
    if (!upcoming) return null;

    const tz = city.timezone || 'Asia/Jerusalem';
    const calc = (d: Date) =>
      calcZmanim(d, city.latitude, city.longitude, zmanimSettings, tz, city.elevation ?? 0);

    const fastDate = new Date();
    fastDate.setDate(fastDate.getDate() + upcoming.daysAhead);
    const z = calc(fastDate);

    let startTime: string;
    if (upcoming.isMajorFast) {
      const prevDay = new Date(fastDate);
      prevDay.setDate(fastDate.getDate() - 1);
      startTime = minToStr(calc(prevDay).shkia);
    } else {
      startTime = minToStr(z.alot);
    }

    return {
      name: upcoming.name,
      startTime,
      endTime: minToStr(z.tzetHakochavim),
      daysAhead: upcoming.daysAhead,
      isMajorFast: upcoming.isMajorFast,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, zmanimSettings, foregroundTick, prefs.fastDays]);

  // ── Misc ────────────────────────────────────────────────────────
  const now        = new Date();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const jewishInfo = useMemo(() => getJewishDayInfo(now), [foregroundTick]);
  // The date strip follows the Jewish day, which turns at tzeit: after it the
  // Hebrew date and the day's label are tomorrow's. The weekday and Gregorian
  // date stay civil, except that Saturday night reads as motzei Shabbat.
  const todayZmanim = useTodayZmanim(cityId);
  const afterTzeit  = !!todayZmanim && todayZmanim.tzetHakochavim > 0
    && now.getHours() * 60 + now.getMinutes() >= todayZmanim.tzetHakochavim;
  const jewishDate  = afterTzeit ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12) : now;
  const stripInfo   = afterTzeit ? getJewishDayInfo(jewishDate) : jewishInfo;
  const greeting   =
    now.getHours() < 12 ? t('home.morning')
    : now.getHours() < 17 ? t('home.noon')
    : t('home.evening');
  const cityName   = city?.name ?? '';
  // The council can colour the header; see utils/cityHeader.ts for the rules
  // (a colour too light for the white text falls back to the default blue).
  const headerColors = resolveHeaderColors(city?.headerColor);

  // ── Quick-access cards ───────────────────────────────────────────
  const { cards: homeCards, save: saveHomeCards } = useHomeCards();
  const [cardsSheet, setCardsSheet] = useState<HomeCardsSheetTarget | null>(null);
  // Shabbat has only two buttons: they open over home rather than on a screen.
  const [shabbatOpen, setShabbatOpen] = useState(false);
  // A module the city holds back offers no card; the saved choice is kept.
  const cardAvailable = (id: HomeCardId) =>
    isSeasonalCard(id) || id === 'Brachot' || (isOffered(modules, id) && !isComingSoon(modules, id));
  const availableCards = [
    ...(['PrayerTimes', 'Brachot', 'Synagogues', 'Shiurim', 'Zmanim'] as HomeCardId[]).filter(cardAvailable),
    ...(Object.keys(SEASONAL_PREF) as HomeCardId[]),
  ];
  const shownCards = (homeCards ?? []).filter(cardAvailable);

  const slideSearch = (toValue: 0 | 1) => Animated.timing(searchAnim, {
    toValue, duration: 350, easing: Easing.inOut(Easing.cubic), useNativeDriver: false,
  });
  const searchInput = useRef<TextInput>(null);
  const searchOpen = searchText !== null;

  // Started only once the field is on screen, and the keyboard only once it has
  // arrived: begun in the tap itself, both kept JS busy and the push was skipped.
  useEffect(() => {
    if (!searchOpen) return;
    const frame = requestAnimationFrame(() => slideSearch(1).start(({ finished }) => {
      if (finished) searchInput.current?.focus();
    }));
    return () => cancelAnimationFrame(frame);
  }, [searchOpen]);

  function openSearch() {
    setSearchText('');
  }

  function closeSearch() {
    Keyboard.dismiss();
    // Unmounted only once the buttons are back; reopening midway cancels this.
    slideSearch(0).start(({ finished }) => { if (finished) setSearchText(null); });
  }

  function submitSearch() {
    const q = (searchText ?? '').trim();
    if (!q) return;
    searchAnim.setValue(0);
    setSearchText(null);
    // `at` makes the same words searched twice count as a new request.
    navigation.navigate('Search', { q, at: Date.now() });
  }

  // ── Pull-down grid of every quick button ─────────────────────────
  // Read by the pan's callbacks, which outlive a render.
  const gridRef = useRef({ open: false, from: 0, travel: 1 });
  gridRef.current.travel = Math.max(1, gridH - rowH);

  function settleGrid(open: boolean, velocity = 0) {
    gridRef.current.open = open;
    if (open) setGridOpen(true);
    Haptics.selectionAsync().catch(() => {});
    Animated.spring(gridAnim, {
      toValue: open ? 1 : 0, velocity, useNativeDriver: false,
      damping: 20, stiffness: 190, mass: 0.9,
    }).start(({ finished }) => { if (finished && !open) setGridOpen(false); });
  }

  // Gesture handler, not PanResponder: on Android the page's ScrollView took
  // every vertical drag before a JS responder could claim it. Here the page
  // waits for this pan to fail, and it fails at once on the wrong direction
  // or on a sideways move, which leaves the row's own scrolling alone.
  const pageScroll = useMemo(() => Gesture.Native(), []);
  const gridPan = useMemo(() => {
    const open = gridOpen;
    return Gesture.Pan()
      .runOnJS(true)
      .enabled(!searchOpen)
      .activeOffsetY(open ? -10 : 10)
      .failOffsetY(open ? 10 : -10)
      .failOffsetX([-14, 14])
      .blocksExternalGesture(pageScroll)
      .onStart(() => {
        gridAnim.stopAnimation(v => { gridRef.current.from = v; });
      })
      .onUpdate(g => {
        const v = gridRef.current.from + g.translationY / gridRef.current.travel;
        gridAnim.setValue(Math.min(1, Math.max(0, v)));
      })
      .onEnd(g => {
        const v = gridRef.current.from + g.translationY / gridRef.current.travel;
        const toOpen = Math.abs(g.velocityY) > 400 ? g.velocityY > 0 : v > 0.5;
        settleGrid(toOpen, g.velocityY / 1000 / gridRef.current.travel);
      });
  }, [gridOpen, searchOpen, pageScroll]);

  function openSearchFromAnywhere() {
    if (gridRef.current.open || gridOpen) {
      gridAnim.stopAnimation();
      gridAnim.setValue(0);
      gridRef.current.open = false;
      setGridOpen(false);
    }
    openSearch();
  }

  function openCardMenu(id: HomeCardId) {
    // Nothing to arrange until the saved choice has been read.
    if (!homeCards) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setCardsSheet(id);
  }

  function renderCard(id: HomeCardId) {
    if (isSeasonalCard(id) && !prefs[SEASONAL_PREF[id]]) return null;
    const onLongPress = () => openCardMenu(id);
    switch (id) {
      case 'PrayerTimes': return <NextPrayerCard key={id} tick={tick} onLongPress={onLongPress} />;
      case 'Synagogues':  return <FavoriteSynagoguesCard key={id} tick={tick} onLongPress={onLongPress} />;
      case 'Shiurim':     return <ShiurimCard key={id} tick={tick} onLongPress={onLongPress} />;
      case 'Zmanim':      return <ZmanimCard key={id} onLongPress={onLongPress} />;
      case 'Brachot':     return <SiddurCard key={id} onLongPress={onLongPress} />;
      // These two render nothing outside their season.
      case 'Omer':        return <OmerCard key={id} now={now} />;
      case 'Hanukkah':    return <HanukkahCard key={id} now={now} />;
      case 'Selichot':    return !!nextSelichot && (
          <TouchableOpacity
            key={id}
            style={styles.selichotCard}
            onPress={() => navigation.navigate('Selichot')}
            activeOpacity={0.85}
          >
            <View style={styles.selichotLeft}>
              <Image source={SEASONAL_ICONS.selichot} style={styles.selichotEmoji} resizeMode="contain" />
            </View>
            <View style={styles.selichotBody}>
              <Text style={styles.selichotHeading}>{t('home.selichot')} · {nextSelichot.label}</Text>
              <Text style={styles.selichotSub}>
                {nextSelichot.occurrences.length === 1
                  ? t('home.selichotOne', { name: nextSelichot.occurrences[0].synagogue.name })
                  : t('home.selichotMany', { n: nextSelichot.occurrences.length, time: nextSelichot.occurrences[0].time })}
              </Text>
            </View>
            <Ionicons name={fwdIcon()} size={18} color={Colors.gold} style={{ marginEnd: 12 }} />
          </TouchableOpacity>
        );
      case 'Shabbat':     return (shabbatInfo?.daysTill ?? 0) <= prefs.shabbatDays && !!shabbat && (shabbatInfo?.daysTill ?? 0) <= prefs.shabbatDays && (
          <TouchableOpacity
            key={id}
            style={styles.shabbatCard}
            onPress={() => navigation.navigate('Zmanim')}
            activeOpacity={0.85}
          >
            <View style={styles.shabbatLeft}>
              <Image source={SEASONAL_ICONS.shabbat} style={styles.shabbatEmoji} resizeMode="contain" />
            </View>
            <View style={styles.shabbatBody}>
              <Text style={styles.shabbatHeading}>{shabbat.heading}</Text>
              {!!shabbatCountdown && (
                <Text style={styles.shabbatCountdown}>{shabbatCountdown}</Text>
              )}

              {/* Two big times side by side */}
              <View style={styles.shabbatTimesRow}>
                <View style={styles.shabbatTimeCol}>
                  <Text style={styles.shabbatTimeLabel}>{shabbat.rightLabel}</Text>
                  <Text style={styles.shabbatBigTime}>{shabbat.rightTime}</Text>
                </View>
                <View style={styles.shabbatTimeCol}>
                  <Text style={styles.shabbatTimeLabel}>{shabbat.leftLabel}</Text>
                  <Text style={styles.shabbatBigTime}>{shabbat.leftTime}</Text>
                </View>
              </View>

              {/* Bottom row: end-of-Shabbat times (two columns, aligned under the times above) */}
              {(!!shabbat.subRight || !!shabbat.subLeft) && (
                <View style={styles.shabbatEndRow}>
                  <View style={styles.shabbatEndCol}>
                    {!!shabbat.subRight && (
                      <>
                        <Text style={styles.shabbatEndItem}>{shabbat.subRight.label}:</Text>
                        <Text style={styles.shabbatEndTime}>{shabbat.subRight.time}</Text>
                      </>
                    )}
                  </View>
                  <View style={styles.shabbatEndCol}>
                    {!!shabbat.subLeft && (
                      <>
                        <Text style={styles.shabbatEndItem}>{shabbat.subLeft.label}:</Text>
                        <Text style={styles.shabbatEndTime}>{shabbat.subLeft.time}</Text>
                      </>
                    )}
                  </View>
                </View>
              )}
            </View>
          </TouchableOpacity>
        );
      case 'YomTov':      return !!yomTovInfo && (
          <TouchableOpacity
            key={id}
            style={styles.yomTovCard}
            onPress={() => navigation.navigate('Zmanim')}
            activeOpacity={0.85}
          >
            <View style={styles.yomTovLeft}>
              <Image source={SEASONAL_ICONS.yomTov} style={styles.yomTovEmoji} resizeMode="contain" />
            </View>
            <View style={styles.yomTovBody}>
              <Text style={styles.yomTovHeading}>
                {yomTovInfo.daysUntilYomTov === 0
                  ? `${t('home.chagSameach')} · ${yomTovInfo.name}`
                  : yomTovInfo.daysUntilYomTov === 1
                    ? `${t('home.candleToday')} · ${yomTovInfo.name}`
                    : yomTovInfo.daysUntilYomTov === 2
                      ? `${t('home.tomorrow')} · ${yomTovInfo.name}`
                      : `${yomTovInfo.name} · ${t('home.inDays', { n: yomTovInfo.daysUntilYomTov })}`}
              </Text>
              {!!yomTovCountdown && (
                <Text style={styles.yomTovCountdown}>{yomTovCountdown}</Text>
              )}
              <View style={styles.yomTovTimesRow}>
                {yomTovInfo.candleTime ? (
                  <View style={styles.yomTovTimeCol}>
                    <Text style={styles.yomTovTimeLabel}>{t('home.yomTovTonight')}</Text>
                    <Text style={styles.yomTovBigTime}>{yomTovInfo.candleTime}</Text>
                  </View>
                ) : (
                  <View style={styles.yomTovTimeCol} />
                )}
                <View style={styles.yomTovTimeCol}>
                  <Text style={styles.yomTovTimeLabel}>{t('home.yomTovEnd')}</Text>
                  <Text style={styles.yomTovBigTime}>{yomTovInfo.endTime}</Text>
                </View>
              </View>
            </View>
          </TouchableOpacity>
        );
      case 'Fast':        return showFastCard && fastInfo && (
          <TouchableOpacity
            key={id}
            style={styles.fastCard}
            onPress={() => navigation.navigate('Zmanim')}
            activeOpacity={0.85}
          >
            <View style={styles.fastLeft}>
              <Image source={SEASONAL_ICONS.fastDay} style={styles.fastLogo} resizeMode="contain" />
            </View>
            <View style={styles.fastBody}>
              <Text style={styles.fastHeading}>
                {fastInfo.daysAhead === 0
                  ? fastInfo.name
                  : fastInfo.daysAhead === 1
                    ? `${t('home.tomorrow')} · ${fastInfo.name}`
                    : fastInfo.daysAhead === 2
                      ? `${t('home.inTwoDays')} · ${fastInfo.name}`
                      : `${fastInfo.name} · ${t('home.inDays', { n: fastInfo.daysAhead })}`}
              </Text>

              <View style={styles.fastTimesRow}>
                <View style={styles.fastTimeCol}>
                  {/* Plain "fast begins/ends" wording rather than the
                      astronomical terms (עלות השחר, צאת הכוכבים) the times
                      are actually computed from — isMajorFast still decides
                      *which* time gets shown (see fastInfo above), it just no
                      longer needs to change the label too. */}
                  <Text style={styles.fastTimeLabel}>{t('home.fastStart')}</Text>
                  <Text style={styles.fastBigTime}>{fastInfo.startTime}</Text>
                </View>
                <View style={styles.fastTimeCol}>
                  <Text style={styles.fastTimeLabel}>{t('home.fastEnd')}</Text>
                  <Text style={styles.fastBigTime}>{fastInfo.endTime}</Text>
                </View>
              </View>

              {!!fastCountdown && (
                <Text style={styles.fastCountdownTxt}>{fastCountdown}</Text>
              )}
            </View>
          </TouchableOpacity>
        );
    }
  }

  // ── Shabbat widget helpers ──────────────────────────────────────
  // heading + two big times (right + left) + an optional bottom row
  const shabbat = useMemo(() => {
    if (!shabbatInfo) return null;
    const { dow, daysTill, candleEarly, candle20, tzetShabbat, rabbeinuTam } = shabbatInfo;

    // During / just after Shabbat — the candle times have passed, so feature
    // the end-of-Shabbat times as the two big numbers.
    if (dow === 6) {
      return {
        heading: t('home.shabbatShalom'),
        rightLabel: t('home.tzetShabbat'),  rightTime: tzetShabbat,
        leftLabel:  t('home.rabbeinuTam'),  leftTime:  rabbeinuTam,
        subRight: null, subLeft: null,
      };
    }

    const heading =
      dow === 5        ? t('home.candleToday')
      : daysTill === 1 ? t('home.shabbatTomorrow')
      : daysTill === 2 ? t('home.shabbatInTwoDays')
      : t('home.shabbatInDays', { n: daysTill });

    return {
      heading,
      // Top row: lighting and the end of Shabbat. Second row: the earlier minhag
      // under the lighting (only where the city has it) and Rabbeinu Tam under
      // the end of Shabbat.
      rightLabel: t('home.candleLighting'),  rightTime: candle20,
      leftLabel:  t('home.tzetShabbat'),     leftTime:  tzetShabbat,
      subRight: candleEarly
        ? { label: t('home.earlyMinhag', { min: zmanimSettings.candleLightingAltMin }), time: candleEarly }
        : null,
      subLeft: { label: t('home.rabbeinuTam'), time: rabbeinuTam },
    };
  }, [shabbatInfo, zmanimSettings.candleLightingAltMin, t]);

  // ── Live countdowns (depend on tick so they update every 30s) ────
  const shabbatCountdown = useMemo(() => {
    if (!shabbatInfo || shabbatInfo.dow !== 5 || !city) return null;
    const tz = city.timezone || 'Asia/Jerusalem';
    const nowMin = cityNowMin(tz);
    const [h, m] = shabbatInfo.candle20.split(':').map(Number);
    const diff = h * 60 + m - nowMin;
    if (diff <= 0) return t('home.candleTimeNow');
    return t('home.inTime', { t: fmtCountdown(diff) });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, shabbatInfo, city, t]);

  const fastCountdown = useMemo(() => {
    if (!fastInfo || fastInfo.daysAhead !== 0 || !city) return null;
    const tz = city.timezone || 'Asia/Jerusalem';
    const nowMin = cityNowMin(tz);
    const [sh, sm] = fastInfo.startTime.split(':').map(Number);
    const startMin = sh * 60 + sm;
    const [eh, em] = fastInfo.endTime.split(':').map(Number);
    const endMin = eh * 60 + em;
    if (nowMin >= endMin) return null; // fast is over
    if (nowMin < startMin) {
      const diff = startMin - nowMin;
      return t('home.fastStartsIn', { t: fmtCountdown(diff) });
    }
    const diff = endMin - nowMin;
    return t('home.fastEndsIn', { t: fmtCountdown(diff) });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, fastInfo, city, t]);

  // Hide the fast card once today's fast has fully ended
  const showFastCard = fastInfo !== null && (
    fastInfo.daysAhead > 0 || fastCountdown !== null
  );

  // Live countdown for Erev Yom Tov (updates every 30s via tick)
  const yomTovCountdown = useMemo(() => {
    if (!yomTovInfo || yomTovInfo.daysUntilYomTov !== 1 || !yomTovInfo.candleTime || !city) return null;
    const tz = city.timezone || 'Asia/Jerusalem';
    const nowMin = cityNowMin(tz);
    const [h, m] = yomTovInfo.candleTime.split(':').map(Number);
    const diff = h * 60 + m - nowMin;
    if (diff <= 0) return t('home.candleTimeNow');
    return t('home.inTime', { t: fmtCountdown(diff) });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, yomTovInfo, city, t]);

  // ──────────────────────────────────────────────────────────────────────────
  // Stays until every update is dismissed. Hidden while kashrut is בקרוב: the
  // banner links into the feed, and a kashrut alert with no way to see which
  // business it concerns is worse than no alert at all.
  const kashrutBanner = kashrutTotal > 0 && !isComingSoon(modules, 'Businesses') && (
    <TouchableOpacity
      style={[
        styles.kashrutBanner,
        kashrutCount > 0 && hasDowngrade && styles.kashrutBannerWarn,
        kashrutCount === 0 && styles.kashrutBannerAllRead,
      ]}
      onPress={() => (navigation as any).navigate('KashrutUpdates')}
      activeOpacity={0.85}
    >
      {kashrutCount > 0 ? (
        <View style={[styles.kashrutBadge, hasDowngrade && { backgroundColor: Colors.danger }]}>
          <Text style={styles.kashrutBadgeTxt}>{kashrutCount}</Text>
        </View>
      ) : (
        <Ionicons name="checkmark-circle" size={24} color={Colors.kosher} />
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.kashrutTitle}>
          {kashrutCount > 0 && hasDowngrade ? '⚠️ ' : ''}{t('home.kashrutUpdates')}
        </Text>
        <Text style={styles.kashrutSub}>
          {kashrutCount > 0
            ? (hasDowngrade ? t('home.kashrutDowngrade') : t('home.kashrutTap'))
            : t('home.allRead')}
        </Text>
      </View>
      <Ionicons
        name={fwdIcon()}
        size={18}
        color={kashrutCount > 0 && hasDowngrade ? Colors.danger : Colors.kosher}
      />

    </TouchableOpacity>
  );

  // ── Quick buttons: one list, drawn in the row and in the pulled-down grid ──
  type QuickButton = 'search' | (typeof QUICK_LINKS)[number];
  const quickButtons: QuickButton[] = [
    'search',
    ...QUICK_LINKS.filter(({ tab }) => (tab === 'Shut'
      // Not a module (an absent module is live): open where the city's desk or קהילה's takes questions.
      ? shutOpenFor(shutConfig, city?.shutSettings?.enabled)
      : isOffered(modules, tab as ModuleKey))
      && (tab !== 'Selichot' || isSelichotWindowOpen())),
  ];
  const gridAvail = Math.max(0, quickWidth - Spacing.md * 2);
  const gridCols = Math.max(4, Math.floor(gridAvail / 78));
  const gridItemW = gridAvail > 0 ? gridAvail / gridCols : 70;

  function renderQuickButton(b: QuickButton, i: number, inGrid: boolean) {
    // In the grid each row of buttons drops in a beat after the one above it.
    const row = Math.floor(i / gridCols);
    const start = Math.min(0.45, 0.15 + row * 0.1);
    const enter = (from: number, to: number) => gridAnim.interpolate({
      inputRange: [start, start + 0.45], outputRange: [from, to], extrapolate: 'clamp',
    });
    const Wrap: any = inGrid ? Animated.View : View;
    const wrapStyle = inGrid ? {
      width: gridItemW, alignItems: 'center' as const,
      opacity: enter(0, 1),
      transform: [{ translateY: enter(-14, 0) }, { scale: enter(0.8, 1) }],
    } : undefined;

    if (b === 'search') {
      return (
        <Wrap key="search" style={wrapStyle}>
          {/* Hidden while open: the field below starts as this circle and is the same button. */}
          <TouchableOpacity
            style={[styles.quickItem, !inGrid && searchOpen && { opacity: 0 }]}
            onPress={inGrid ? openSearchFromAnywhere : openSearch}
            activeOpacity={0.75}
            accessibilityRole="button"
          >
            <View style={[styles.quickItemIcon, { backgroundColor: Colors.primary + '1C' }]}>
              <Image source={MODULE_ICONS.Search!} style={{ width: 36, height: 36 }} resizeMode="contain" />
            </View>
            <Text style={styles.quickItemLabel} numberOfLines={2}>{t('nav.search')}</Text>
          </TouchableOpacity>
        </Wrap>
      );
    }

    const { icon, label, tab, color } = b;
    const customIcon = tab === 'Selichot' ? SEASONAL_ICONS.selichot : MODULE_ICONS[tab];
    const soon = isComingSoon(modules, tab as ModuleKey);
    const badgeCount =
      tab === 'Events'      ? unreadCount  :
      tab === 'Businesses' ? (soon ? 0 : kashrutCount) : 0;
    const badgeRed =
      (tab === 'Events'     && unreadAlerts.length > 0) ||
      (tab === 'Businesses' && hasDowngrade);
    const cardId = isQuickCardId(tab) && cardAvailable(tab) ? tab : null;
    return (
      <Wrap key={tab} style={wrapStyle}>
        <TouchableOpacity
          style={styles.quickItem}
          onPress={() => {
            if (tab === 'Eruv' && !soon) setShabbatOpen(true);
            else (navigation as any).navigate(tab);
            // Back on home, the row is as it was left before the pull.
            if (inGrid) {
              gridAnim.setValue(0);
              gridRef.current.open = false;
              setGridOpen(false);
            }
          }}
          onLongPress={cardId ? () => openCardMenu(cardId) : undefined}
          activeOpacity={0.75}
        >
          <View style={[styles.quickItemIcon, { backgroundColor: color + '1C' }]}>
            {customIcon ? (
              <Image source={customIcon} style={{ width: 40, height: 40 }} resizeMode="contain" />
            ) : (
              <Ionicons name={icon as any} size={24} color={color} />
            )}
            {badgeCount > 0 && (
              <View style={[styles.quickBadge, badgeRed && { backgroundColor: Colors.danger }]}>
                <Text style={styles.quickBadgeTxt}>{badgeCount}</Text>
              </View>
            )}
            {/* Marks a button whose card is on this screen. */}
            {cardId && shownCards.includes(cardId) && (
              <View style={[styles.quickPinned, { backgroundColor: color }]}>
                <Ionicons name="checkmark" size={10} color={Colors.white} />
              </View>
            )}
            {/* Straddles the bottom edge of the icon so it costs the row no
                height — the outlined pill under the label made every tile
                taller, for one item out of nine. */}
            {soon && (
              <View style={styles.quickSoonWrap} pointerEvents="none">
                <ComingSoonBadge color={color} filled />
              </View>
            )}
          </View>
          <Text style={styles.quickItemLabel} numberOfLines={2}>{t(label)}</Text>
        </TouchableOpacity>
      </Wrap>
    );
  }

  return (
    <View style={styles.container}>
      {/* Fixed colour cap: same shade as the gradient start.
          Stays behind the transparent status bar even when the user scrolls,
          so the white icons stay visible at all times. */}
      <View style={{ height: top, backgroundColor: headerColors.top }} />

      <GestureDetector gesture={pageScroll}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        // Or the first tap on the search field's X only closes the keyboard.
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: bottom + 32 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            enabled={!rowTouched}
            colors={[Colors.primary]}
            tintColor={Colors.primary}
          />
        }
      >
      {/* ── Gradient header ──────────────────────────────────────── */}
      <LinearGradient
        colors={[headerColors.top, headerColors.bottom]}
        style={[styles.header, { paddingTop: 16, paddingBottom: 0 }]}
      >
        <View style={styles.headerRow}>
          {/* Greeting */}
          <View style={styles.greetingCol}>
            {/* The way to the profile: avatar, greeting and name read as "this is
                me". The avatar sits on the greeting's line so that the name and
                the city below start at the same edge as it does. */}
            <TouchableOpacity
              style={styles.profileBlock}
              onPress={() => navigation.navigate('Profile')}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={t('nav.profile')}
            >
              <View style={styles.greetingRow}>
                <View style={styles.avatar}>
                  <Image source={avatarFor(isGuest ? null : appUser)} style={{ width: 38, height: 38 }} resizeMode="contain" />
                  {needsAttention && (
                    <View style={styles.avatarMark}><Text style={styles.avatarMarkTxt}>!</Text></View>
                  )}
                </View>
                <Text style={styles.greeting}>{greeting} 👋</Text>
              </View>
              <Text style={styles.userName} numberOfLines={1}>{appUser?.displayName ?? t('common.guest')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.cityRow}
              onPress={() => setCityPickerOpen(true)}
              activeOpacity={0.7}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Ionicons name="location-outline" size={14} color="rgba(255,255,255,0.95)" />
              <Text style={styles.cityName}>{cityName || tr("בחר עיר")}</Text>
              <Ionicons name="swap-horizontal-outline" size={15} color="rgba(255,255,255,0.95)" />
            </TouchableOpacity>
          </View>

          {/* The religious council's emblem: identifies this as the council's own
              app. Draws nothing for a city that has not supplied one. */}
          <CouncilLogo size={112} />
        </View>
        {/* Date strip: what used to be a badge beside the greeting. One line
            across the full width, leaving the header's right side to the
            greeting and its left to the council's emblem. */}
        <View style={styles.dateStrip}>
          {/* One line, always: the day as a letter, the Gregorian date numeric,
              and the font shrinks before it would ever wrap. */}
          <Text style={styles.dateStripTxt} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
            {[
              currentLang() === 'he'
                ? (now.getDay() === 6 ? (afterTzeit ? 'מוצ״ש' : 'שבת') : `יום ${'אבגדהוש'[now.getDay()]}׳`)
                : now.toLocaleDateString(dateLocale(), { weekday: 'short' }),
              formatHebrewDate(jewishDate),
              `${now.getDate()}.${now.getMonth() + 1}`,
              // One label, not two: a holiday or Rosh Chodesh takes the slot the
              // parasha would have, so the line never grows past one row.
              stripInfo.yomTov || stripInfo.roshChodesh
                || (stripInfo.parasha ? tr("פ׳ {{parasha}}", { parasha: stripInfo.parasha }) : ''),
            ].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </LinearGradient>

      {/* ── Quick actions row — right below gradient header ──────── */}
      <GestureDetector gesture={gridPan}>
      <View
        style={styles.quickRowWrap}
        onLayout={e => setQuickWidth(e.nativeEvent.layout.width)}
        onTouchStart={() => setRowTouched(true)}
        onTouchEnd={() => setRowTouched(false)}
        onTouchCancel={() => setRowTouched(false)}
      >
      {/* Grows from the row's height to the grid's as the handle is pulled. */}
      <Animated.View
        style={rowH > 0 && gridH > 0 ? {
          overflow: 'hidden',
          height: gridAnim.interpolate({ inputRange: [0, 1], outputRange: [rowH, gridH] }),
        } : undefined}
      >
      {/* The row sinks and fades as the grid comes in over it. */}
      <Animated.View
        onLayout={e => setRowH(e.nativeEvent.layout.height)}
        pointerEvents={gridOpen ? 'none' : 'auto'}
        style={{
          opacity: gridAnim.interpolate({ inputRange: [0, 0.35], outputRange: [1, 0], extrapolate: 'clamp' }),
          transform: [{ translateY: gridAnim.interpolate({ inputRange: [0, 0.35], outputRange: [0, 10], extrapolate: 'clamp' }) }],
        }}
      >
      {/* The buttons slide out ahead of the growing field and back behind it. */}
      <Animated.View
        pointerEvents={searchText !== null ? 'none' : 'auto'}
        importantForAccessibility={searchText !== null ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={searchText !== null}
        style={{
          opacity: searchAnim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
          transform: [{ translateX: searchAnim.interpolate({
            inputRange: [0, 1], outputRange: [0, I18nManager.isRTL ? -quickWidth : quickWidth],
          }) }],
        }}
      >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickRow}
      >
        {quickButtons.map((b, i) => renderQuickButton(b, i, false))}
      </ScrollView>
      </Animated.View>
      </Animated.View>
      {/* Always laid out, so its height is known before the first pull. */}
      <View
        style={[styles.quickGrid, { position: 'absolute', top: 0, start: 0, end: 0 }]}
        onLayout={e => setGridH(e.nativeEvent.layout.height)}
        pointerEvents={gridOpen ? 'box-none' : 'none'}
        importantForAccessibility={gridOpen ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!gridOpen}
      >
        {quickButtons.map((b, i) => renderQuickButton(b, i, true))}
      </View>
      </Animated.View>
      {!searchOpen && (
        <TouchableOpacity
          style={styles.quickHandle}
          onPress={() => settleGrid(!gridRef.current.open)}
          activeOpacity={0.6}
          hitSlop={{ top: 6, bottom: 6 }}
          accessibilityRole="button"
          accessibilityLabel={gridOpen ? tr("הסתר את כל הכפתורים") : tr("הצג את כל הכפתורים")}
        >
          {/* Two halves of a chevron: a down-pointing hint while closed, up once open. */}
          <View style={styles.quickHandleBars}>
            <Animated.View style={[styles.quickHandleBar, { transform: [{ rotate: gridAnim.interpolate({
              inputRange: [0, 1], outputRange: ['14deg', '-14deg'], extrapolate: 'clamp',
            }) }] }]} />
            <Animated.View style={[styles.quickHandleBar, { transform: [{ rotate: gridAnim.interpolate({
              inputRange: [0, 1], outputRange: ['-14deg', '14deg'], extrapolate: 'clamp',
            }) }] }]} />
          </View>
        </TouchableOpacity>
      )}
      {searchText !== null && (
        <Animated.View
          // Starts exactly over the button's circle, with the logo at the same
          // size and centre, so it reads as one logo shrinking into the field.
          style={[styles.searchBox, {
            start: searchAnim.interpolate({ inputRange: [0, 1], outputRange: [Spacing.md + 8, Spacing.md] }),
            top: searchAnim.interpolate({ inputRange: [0, 1], outputRange: [14, 17] }),
            height: searchAnim.interpolate({ inputRange: [0, 1], outputRange: [54, 48] }),
            width: searchAnim.interpolate({
              inputRange: [0, 1], outputRange: [54, Math.max(54, quickWidth - Spacing.md * 2)],
            }),
            paddingStart: searchAnim.interpolate({ inputRange: [0, 1], outputRange: [7.5, 12.5] }),
          }]}
        >
          <TouchableOpacity onPress={submitSearch} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('nav.search')}>
            <Animated.Image
              source={MODULE_ICONS.Search!}
              style={{
                width: searchAnim.interpolate({ inputRange: [0, 1], outputRange: [36, 26] }),
                height: searchAnim.interpolate({ inputRange: [0, 1], outputRange: [36, 26] }),
              }}
              resizeMode="contain"
            />
          </TouchableOpacity>
          <TextInput
            ref={searchInput}
            style={styles.searchInput}
            value={searchText}
            onChangeText={setSearchText}
            onSubmitEditing={submitSearch}
            placeholder={tr("בתי כנסת, כשרות, אירועים, גמ\"חים...")}
            placeholderTextColor={Colors.textMuted}
            textAlign="right"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          <TouchableOpacity onPress={closeSearch} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr("ביטול")}>
            <Ionicons name="close" size={20} color={Colors.textMuted} />
          </TouchableOpacity>
        </Animated.View>
      )}
      </View>
      </GestureDetector>

      {/* ── Main content ─────────────────────────────────────────── */}
      <View style={styles.content}>

        {/* Above everything else — an unverified address means no password
            recovery, and the user needs to know that before they need it. */}
        <EmailVerificationBanner compact />

        {/* An unread kashrut change affects what someone eats today, so it leads. */}
        {kashrutCount > 0 && kashrutBanner}

        <CommunityAdminCard />
        <MyCommunitiesCard />

        {/* ── The home cards, in the resident's order ─────── */}
        {shownCards.map(renderCard)}

        {/* Once read, the banner steps down to here. */}
        {kashrutCount === 0 && kashrutBanner}

        {/* ── Eruv status banner — shown when status is known ── */}
        {eruvStatus && (
          <TouchableOpacity
            style={[
              styles.eruvBanner,
              eruvStatus.status === 'invalid' && styles.eruvBannerWarn,
              eruvStatus.status === 'valid'   && styles.eruvBannerOk,
            ]}
            onPress={() => (navigation as any).navigate('EruvMap')}
            activeOpacity={0.85}
          >
            <Ionicons
              name={eruvStatus.status === 'valid' ? 'shield-checkmark' : eruvStatus.status === 'invalid' ? 'shield' : 'shield-outline'}
              size={24}
              color={eruvStatus.status === 'valid' ? Colors.success : eruvStatus.status === 'invalid' ? Colors.danger : Colors.gold}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.eruvTitle, eruvStatus.status === 'invalid' && { color: Colors.danger }]}>
                {eruvStatus.status === 'valid' ? t('home.eruvValid') : eruvStatus.status === 'invalid' ? t('home.eruvInvalid') : t('home.eruvUnknown')}
              </Text>
              {eruvStatus.notes ? (
                <Text style={styles.eruvSub} numberOfLines={1}>{eruvStatus.notes}</Text>
              ) : (
                <Text style={styles.eruvSub}>{t('home.tapForMap')}</Text>
              )}
            </View>
            <Ionicons name={fwdIcon()} size={18} color={eruvStatus.status === 'invalid' ? Colors.danger : Colors.gold} />
          </TouchableOpacity>
        )}

        {/* ── Events & alerts banner ──────────────────────── */}
        {unreadCount > 0 && (
          <TouchableOpacity
            style={[styles.eventsBanner, unreadAlerts.length > 0 && styles.eventsBannerWarn]}
            onPress={() => navigation.navigate('Events')}
            activeOpacity={0.85}
          >
            <View style={[styles.eventsBadge, unreadAlerts.length > 0 && { backgroundColor: Colors.danger }]}>
              <Text style={styles.eventsBadgeTxt}>{unreadCount}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.eventsTitle}>
                {unreadAlerts.length > 0 ? '🚨 ' : '📅 '}{t('home.eventsAndAlerts')}
              </Text>
              <Text style={styles.eventsSub}>
                {unreadAlerts.length > 0
                  ? t('home.unreadAlerts', { n: unreadAlerts.length })
                  : t('home.tapForEvents')}
              </Text>
            </View>
            <Ionicons name={fwdIcon()} size={18} color={unreadAlerts.length > 0 ? Colors.danger : Colors.events} />
          </TouchableOpacity>
        )}

        {/* ── My events — only once there is at least one ─────────────────── */}
        {myEventsCount > 0 && (
          <TouchableOpacity
            style={styles.myEventsCard}
            onPress={() => (navigation as any).navigate('MyEvents')}
            activeOpacity={0.85}
          >
            <View style={styles.myEventsBadge}>
              <Text style={styles.myEventsBadgeTxt}>{myEventsCount}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.myEventsTitle}>{t('home.myEvents')}</Text>
              <Text style={styles.myEventsSub}>
                {myEventsCount === 1 ? t('home.myEventsOne') : t('home.myEventsMany', { n: myEventsCount })}
              </Text>
            </View>
            <Ionicons name={fwdIcon()} size={18} color={Colors.events} />
          </TouchableOpacity>
        )}


        {homeCards && (
          <TouchableOpacity
            style={styles.customizeBtn}
            onPress={() => setCardsSheet('all')}
            activeOpacity={0.7}
            accessibilityRole="button"
          >
            <Ionicons name="options-outline" size={16} color={Colors.textSecondary} />
            <Text style={styles.customizeTxt}>{t('home.customizeHome')}</Text>
          </TouchableOpacity>
        )}

      </View>
      </ScrollView>
      </GestureDetector>

      {shabbatOpen && (
        <TilePopup
          title={tr("שבת")}
          color={Colors.goldDeep}
          tiles={shabbatTiles(navigation)}
          onClose={() => setShabbatOpen(false)}
        />
      )}

      <HomeCardsSheet
        target={cardsSheet}
        cards={homeCards ?? []}
        available={availableCards}
        onChange={saveHomeCards}
        onClose={() => setCardsSheet(null)}
      />

      <CityPicker
        visible={cityPickerOpen}
        selectedCityId={cityId}
        title={tr("עיר לצפייה")}
        hint={tr("בחירת עיר כאן משנה רק את המידע המוצג. התראות עירוב וכשרות ממשיכות להגיע מעיר הבית שלך, ואותה אפשר לשנות בפרופיל.")}
        onSelect={async (c: City) => { await switchCity(c.id); }}
        onClose={() => setCityPickerOpen(false)}
      />
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  // ── Header ────────────────────────────────────────────────────
  header: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  greetingCol: { flex: 1, marginRight: Spacing.sm },
  greeting:   { fontSize: 14, color: 'rgba(255,255,255,0.75)' },
  userName:   { fontSize: 22, fontWeight: '800', color: Colors.white },
  profileBlock: { alignSelf: 'flex-start', gap: 4 },
  greetingRow:  { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // White and raised off the header, so it reads as a button and not a letter in a dot.
  avatar:     {
    width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.white,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.35, shadowRadius: 4, elevation: 6,
  },
  avatarMark: {
    position: 'absolute', top: -5, end: -5, width: 18, height: 18, borderRadius: 9,
    backgroundColor: Colors.danger, borderWidth: 1.5, borderColor: Colors.white,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarMarkTxt: { fontSize: 11, lineHeight: 14, fontWeight: '900', color: Colors.white },
  // A pill, not bare text: the border and fill are what say "this is a button".
  cityRow:    {
    flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6, alignSelf: 'flex-start',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)',
  },
  cityName:   { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.95)' },

  dateStrip: {
    marginHorizontal: -Spacing.lg,
    marginTop: Spacing.md,
    paddingVertical: 9,
    paddingHorizontal: Spacing.lg,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
  },
  dateStripTxt: { fontSize: 13, fontWeight: '700', color: Colors.white, textAlign: 'center' },

  dayBadge: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
    alignItems: 'center',
    minWidth: 118,
  },
  dayText:       { fontSize: 11, color: Colors.accentLight, fontWeight: '600', marginBottom: 2 },
  dateHebrew:    { fontSize: 15, color: Colors.white, fontWeight: '800', textAlign: 'center' },
  dateGregorian: { fontSize: 11, color: 'rgba(255,255,255,0.55)', marginTop: 3, textAlign: 'center' },
  yomTovBadge:   { fontSize: 11, color: Colors.goldBright, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  parashaBadge:  { fontSize: 10, color: 'rgba(255,255,255,0.65)', marginTop: 3, textAlign: 'center' },
  omerBadge:     { fontSize: 10, color: Colors.goldMuted, fontWeight: '600', marginTop: 3, textAlign: 'center' },

  // ── Content ───────────────────────────────────────────────────
  content: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md },

  // ── Kashrut updates banner ────────────────────────────────────
  kashrutBanner: {
    flexDirection:   'row',
    alignItems:      'center',
    gap:             Spacing.sm,
    backgroundColor: Colors.kosher + '12',
    borderRadius:    Radius.md,
    borderWidth:     1,
    borderColor:     Colors.kosher + '40',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    marginBottom:    Spacing.md,
  },
  myEventsCard: {
    flexDirection:   'row',
    alignItems:      'center',
    gap:             Spacing.sm,
    backgroundColor: Colors.events + '12',
    borderRadius:    Radius.md,
    borderWidth:     1,
    borderColor:     Colors.events + '40',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    marginBottom: Spacing.md,
  },
  myEventsBadge:    { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: Colors.events, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  myEventsBadgeTxt: { fontSize: 14, fontWeight: '800', color: '#fff' },
  myEventsTitle:    { fontSize: 15, fontWeight: '800', color: Colors.text },
  myEventsSub:      { fontSize: 12, color: Colors.textSecondary, marginTop: 1 },

  kashrutBannerWarn:    { backgroundColor: Colors.danger + '10', borderColor: Colors.danger + '50' },
  kashrutBannerAllRead: { backgroundColor: Colors.kosher + '08', borderColor: Colors.kosher + '25' },
  kashrutBadge:    { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: Colors.kosher, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  kashrutBadgeTxt: { fontSize: 14, fontWeight: '800', color: '#fff' },
  kashrutTitle:    { fontSize: 15, fontWeight: '800', color: Colors.text },
  kashrutSub:      { fontSize: 12, color: Colors.textSecondary, marginTop: 1 },

  // ── Eruv banner ───────────────────────────────────────────────
  eruvBanner: {
    flexDirection:   'row',
    alignItems:      'center',
    gap:             Spacing.sm,
    backgroundColor: Colors.gold + '12',
    borderRadius:    Radius.md,
    borderWidth:     1,
    borderColor:     Colors.gold + '40',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    marginBottom:    Spacing.md,
  },
  eruvBannerWarn: { backgroundColor: Colors.danger + '10', borderColor: Colors.danger + '50' },
  eruvBannerOk:   { backgroundColor: Colors.success + '0E', borderColor: Colors.success + '35' },
  eruvTitle:      { fontSize: 15, fontWeight: '800', color: Colors.text },
  eruvSub:        { fontSize: 12, color: Colors.textSecondary, marginTop: 1 },

  // ── Events & alerts banner ────────────────────────────────────
  eventsBanner: {
    flexDirection:   'row',
    alignItems:      'center',
    gap:             Spacing.sm,
    backgroundColor: Colors.events + '12',
    borderRadius:    Radius.md,
    borderWidth:     1,
    borderColor:     Colors.events + '40',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    marginBottom:    Spacing.md,
  },
  eventsBannerWarn: { backgroundColor: Colors.danger + '10', borderColor: Colors.danger + '50' },
  eventsBadge:    { minWidth: 26, height: 26, borderRadius: 13, backgroundColor: Colors.events, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  eventsBadgeTxt: { fontSize: 14, fontWeight: '800', color: '#fff' },
  eventsTitle:    { fontSize: 15, fontWeight: '800', color: Colors.text },
  eventsSub:      { fontSize: 12, color: Colors.textSecondary, marginTop: 1 },

  // ── Shabbat widget ────────────────────────────────────────────
  shabbatCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.gold + '50',
    ...Shadow.card,
  },
  shabbatLeft: {
    width: 68,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.gold + '18',
  },
  shabbatEmoji:      { width: 60, height: 60 },
  shabbatBody:       { flex: 1, paddingVertical: 14, paddingHorizontal: 16 },
  shabbatHeading:    { fontSize: 14, color: Colors.text, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
  shabbatTimesRow:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  shabbatTimeCol:    { alignItems: 'center', flex: 1 },
  shabbatTimeLabel:  { fontSize: 12, color: Colors.textSecondary, fontWeight: '600', marginBottom: 2 },
  shabbatBigTime:    { fontSize: 28, fontWeight: '800', color: Colors.goldDeep, lineHeight: 32 },
  shabbatEndRow:     { flexDirection: 'row', marginTop: 12 },
  shabbatEndCol:     { flex: 1, alignItems: 'center' },
  shabbatEndItem:    { fontSize: 13, color: Colors.textSecondary, textAlign: 'center' },
  shabbatEndTime:    { fontSize: 13, color: Colors.goldDeep, fontWeight: '700' },
  shabbatCountdown:  { fontSize: 13, color: Colors.goldDeep, fontWeight: '700', textAlign: 'center', marginTop: -4, marginBottom: 8 },

  // ── Fast day widget ───────────────────────────────────────────
  selichotCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.gold + '50',
    ...Shadow.card,
  },
  selichotLeft: {
    width: 68,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.gold + '18',
  },
  selichotEmoji:   { width: 60, height: 60 },
  selichotBody:    { flex: 1, paddingVertical: 14, paddingHorizontal: 16 },
  selichotHeading: { fontSize: 15, fontWeight: '800', color: Colors.text },
  selichotSub:     { fontSize: 12.5, color: Colors.textSecondary, marginTop: 3 },

  fastCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.events + '50',
    ...Shadow.card,
  },
  fastLeft: {
    width: 68,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.events + '18',
  },
  fastLogo:        { width: 60, height: 60 },
  fastBody:        { flex: 1, paddingVertical: 14, paddingHorizontal: 16 },
  fastHeading:     { fontSize: 14, color: Colors.text, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
  fastTimesRow:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  fastTimeCol:     { alignItems: 'center', flex: 1 },
  fastTimeLabel:   { fontSize: 12, color: Colors.textSecondary, fontWeight: '600', marginBottom: 2 },
  fastBigTime:     { fontSize: 28, fontWeight: '800', color: Colors.events, lineHeight: 32 },
  fastCountdownTxt:{ fontSize: 13, color: Colors.events, fontWeight: '700', textAlign: 'center', marginTop: 10 },

  // ── Yom Tov widget ───────────────────────────────────────────
  yomTovCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: '#E07B2A50',
    ...Shadow.card,
  },
  yomTovLeft: {
    width: 68,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E07B2A18',
  },
  yomTovEmoji:      { width: 60, height: 60 },
  yomTovBody:       { flex: 1, paddingVertical: 14, paddingHorizontal: 16 },
  yomTovHeading:    { fontSize: 14, color: Colors.text, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
  yomTovCountdown:  { fontSize: 13, color: '#E07B2A', fontWeight: '700', textAlign: 'center', marginTop: -4, marginBottom: 8 },
  yomTovTimesRow:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  yomTovTimeCol:    { alignItems: 'center', flex: 1 },
  yomTovTimeLabel:  { fontSize: 12, color: Colors.textSecondary, fontWeight: '600', marginBottom: 2 },
  yomTovBigTime:    { fontSize: 28, fontWeight: '800', color: '#E07B2A', lineHeight: 32 },

  // ── Sections ─────────────────────────────────────────────────
  section:       { marginBottom: Spacing.lg },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm },
  sectionTitle:  { fontSize: 18, fontWeight: '700', color: Colors.text, marginBottom: Spacing.sm },
  seeAll:        { fontSize: 13, color: Colors.primary, fontWeight: '600' },

  // ── Quick actions horizontal row ─────────────────────────────
  quickRowWrap: {
    backgroundColor: Colors.cardBackground,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 4,
  },
  quickRow: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    gap: 0,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.md,
    paddingTop: 14,
    paddingBottom: 4,
    rowGap: 16,
  },
  quickHandle: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 16,
    marginTop: -6,
  },
  // Fixed left-to-right: the chevron's halves must not swap sides in RTL.
  quickHandleBars: { flexDirection: 'row', direction: 'ltr' },
  quickHandleBar: {
    width: 14, height: 4, borderRadius: 2,
    marginHorizontal: -1,
    backgroundColor: Colors.textMuted, opacity: 0.45,
  },
  searchBox: {
    position: 'absolute', overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingEnd: 12.5,
    borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.primary, backgroundColor: Colors.background,
  },
  searchInput: { flex: 1, fontSize: 15, color: Colors.text, padding: 0 },
  quickItem: {
    alignItems: 'center',
    gap: 6,
    width: 70,
  },
  quickItemIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickItemLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.text,
    textAlign: 'center',
    lineHeight: 14,
  },
  quickSoonWrap: {
    position: 'absolute', left: -8, right: -8, bottom: -6,
    alignItems: 'center',
  },
  quickBadge: {
    position: 'absolute',
    top: 1,
    right: 1,
    backgroundColor: Colors.kosher,
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: Colors.cardBackground,
  },
  quickBadgeTxt: { fontSize: 9, color: Colors.white, fontWeight: '800' },
  quickPinned: {
    position: 'absolute', top: 1, left: 1,
    width: 16, height: 16, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: Colors.cardBackground,
  },

  customizeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  customizeTxt: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },
});
