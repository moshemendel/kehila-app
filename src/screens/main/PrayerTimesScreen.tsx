import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  View, Text, FlatList, StyleSheet,
  TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAnalyticsTrack } from '../../services/analytics';
import * as Location from 'expo-location';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useCityId } from '../../hooks/useCityId';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSynagogueZmanim } from '../../hooks/useSynagogueZmanim';
import { Colors, Spacing, Radius, Shadow, CardShellFlush } from '../../utils/theme';
import { Synagogue } from '../../types';
import {
  parseTimeToMinutes, nowInMinutes, hebrewDayOfWeek, tomorrowDayOfWeek,
  todayDayNumber, tomorrowDayNumber, STARTED_GRACE_MIN, resolveSlotTime, dropMergedMinyanim, slotRunsInSeason, fridayMinchaSlots, exceptionsOn, findCancellation, slotRunsOnDay,
} from '../../utils/prayerUtils';
import { useShivaHouses } from '../../hooks/useShivaHouses';
import { usePreferences } from '../../context/PreferencesContext';
import { useFavorites } from '../../context/FavoritesContext';
import { SHIVA_ID_PREFIX, shivaAsPlace, shivaMinyanimOn } from '../../utils/shiva';
import FilterBar from '../../components/FilterBar';
import ScreenHeader from '../../components/ScreenHeader';
import { reachInTime, formatMinutes, walkingMinutes, drivingMinutes, haversineKm } from '../../utils/travel';
import { fwdIcon } from '../../i18n';
import { tr } from '../../i18n/tr';

// ─── Types ────────────────────────────────────────────────────────────────────
type PrayerType = 'shacharit' | 'mincha' | 'maariv';

interface PrayerSlot {
  synagogue: Synagogue;
  type: PrayerType;
  time: string;
  timeMinutes: number;
  distanceKm: number | null;
  isPast: boolean;
  /** Minutes since it began, while it is still within its grace window. */
  startedAgo?: number;
  /** Read from the erev Shabbat board rather than the weekday one. */
  erevShabbat?: boolean;
  /** Held only on set dates, not every week. */
  temporary?: boolean;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const PRAYER_HE: Record<PrayerType, string> = {
  get shacharit() { return tr("שחרית"); }, get mincha() { return tr("מנחה"); }, get maariv() { return tr("ערבית"); },
};

/** Past/started state of a slot at `timeMinutes`, for the day being viewed. */
function slotTiming(type: PrayerType, timeMinutes: number, nowMin: number, isTomorrow: boolean) {
  if (isTomorrow || timeMinutes > nowMin) return { isPast: false, startedAgo: undefined };
  const ago = nowMin - timeMinutes;
  return ago < STARTED_GRACE_MIN[type]
    ? { isPast: false, startedAgo: ago }
    : { isPast: true,  startedAgo: undefined };
}

const PRAYER_COLOR: Record<PrayerType, string> = {
  shacharit: Colors.shacharit,
  mincha:    Colors.primary,
  maariv:    Colors.maariv,
};

function synNusachValues(syn: Synagogue): string[] {
  if (Array.isArray(syn.nusach)) return syn.nusach.filter(Boolean);
  return syn.nusach ? [syn.nusach as unknown as string] : [];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatDist(km: number): string {
  return km < 1 ? tr("{{p0}} מ'", { p0: Math.round(km * 1000) }) : tr("{{p0}} ק\"מ", { p0: km.toFixed(1) });
}

function formatCountdown(minutesLeft: number): string {
  if (minutesLeft <= 0) return '';
  if (minutesLeft === 1) return tr("עוד דקה");
  if (minutesLeft < 60) {
    return tr("עוד {{minutesLeft}} דקות", { minutesLeft });
  }
  const h = Math.floor(minutesLeft / 60);
  const m = minutesLeft % 60;
  if (h === 1) {
    if (m === 0) return tr("עוד שעה");
    return m === 1 ? tr("עוד שעה ודקה") : tr("עוד שעה ו{{m}} דקות", { m });
  }
  if (m === 0) return tr("עוד {{h}} שעות", { h });
  return m === 1 ? tr("עוד {{h}} שעות ודקה", { h }) : tr("עוד {{h}} שעות ו{{m}} דקות", { h, m });
}

function currentTimeString(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// ─── Screen ───────────────────────────────────────────────────────────────────
/**
 * One prayer-time row, memoised.
 *
 * A weekday resolves to roughly 176 of these across the city's 69 synagogues,
 * and each card is a couple of dozen native views. Built inline they were all
 * constructed in one synchronous pass; behind a FlatList only the handful on
 * screen exist, and memo lets a re-render skip any row whose slot, clock
 * minute and day are unchanged.
 */
const PrayerSlotRow = React.memo(function PrayerSlotRow({
  slot, nowMin, viewDay, onOpen,
}: {
  slot:    PrayerSlot;
  nowMin:  number;
  viewDay: 'today' | 'tomorrow';
  onOpen:  (syn: Synagogue) => void;
}) {
  const color       = PRAYER_COLOR[slot.type];
  const minutesLeft = slot.timeMinutes - nowMin;
  // Don't show countdowns for tomorrow — they'd show "עוד 14 שעות" which is useless
  const countdown   = viewDay === 'today' && !slot.isPast ? formatCountdown(minutesLeft) : '';
  const started     = slot.startedAgo !== undefined;
  const isVeryClose = viewDay === 'today' && !slot.isPast && !started && minutesLeft <= 15;
  // Only meaningful for today's upcoming slots — a countdown to
  // tomorrow's shacharit says nothing about whether you can walk there.
  const reach = (viewDay === 'today' && !slot.isPast && !started)
    ? reachInTime(slot.distanceKm, minutesLeft)
    : { kind: 'unknown' as const, walkMin: 0, driveMin: 0 };
  // Already under way: "can you make it" no longer applies, but how long the
  // trip takes does, so show both times without graying either out.
  const travel = started && slot.distanceKm !== null
    ? { kind: 'walk-ok' as const, walkMin: walkingMinutes(slot.distanceKm), driveMin: drivingMinutes(slot.distanceKm) }
    : reach;
  const cantWalk = reach.kind === 'drive-only' || reach.kind === 'late';

  return (
    <TouchableOpacity
      style={s.card}
      onPress={() => onOpen(slot.synagogue)}
      activeOpacity={0.82}
    >
      {/* Left color bar */}
      <View style={[s.colorBar, { backgroundColor: color }]} />

      <View style={s.cardBody}>
        {/* Top row: name + prayer chip */}
        <View style={s.cardTop}>
          <Text style={s.synName} numberOfLines={1}>{slot.synagogue.name}</Text>
          <View style={[s.prayerChip, { backgroundColor: color + '20', borderColor: color + '50' }]}>
            <Text style={[s.prayerChipTxt, { color }]}>{slot.erevShabbat ? tr("מנחה ע״ש") : PRAYER_HE[slot.type]}</Text>
          </View>
        </View>

        {/* Middle row: address + distance */}
        <View style={s.cardMid}>
          <Ionicons name="location-outline" size={11} color={Colors.textMuted} />
          <Text style={s.synAddr} numberOfLines={1}>{slot.synagogue.address.he ?? slot.synagogue.address.en ?? ''}</Text>
          {slot.distanceKm !== null && (
            <Text style={s.distTxt}>{formatDist(slot.distanceKm)}</Text>
          )}
        </View>

        {/* Travel row — both modes, so the choice is the reader's.
            For short hops these come out level: driving carries a
            fixed overhead for reaching the car and parking, which is
            real and usually forgotten. The walking figure greys out
            when there isn't time to walk, so the icons carry the
            state and the badge below only has to name it once. */}
        {travel.kind !== 'unknown' && (
          <View style={s.travelRow}>
            <Ionicons name="walk-outline" size={12}
              color={cantWalk ? Colors.textMuted : Colors.textSecondary} />
            <Text style={[s.travelTxt, cantWalk && s.travelTxtOff]}>
              {formatMinutes(travel.walkMin)}
            </Text>
            <Text style={s.travelSep}>·</Text>
            <Ionicons name="car-outline" size={12}
              color={reach.kind === 'late' ? Colors.textMuted : Colors.textSecondary} />
            <Text style={[s.travelTxt, reach.kind === 'late' && s.travelTxtOff]}>
              {formatMinutes(travel.driveMin)}
            </Text>
          </View>
        )}

        {/* Bottom row: time + countdown */}
        <View style={s.cardBottom}>
          <Text style={[s.timeText, { color }]}>{slot.time}</Text>
          {slot.temporary && (
            <View style={s.countdownBadge}><Text style={s.countdownTxt}>{tr("זמני")}</Text></View>
          )}
          {started && (
            <View style={s.startedBadge}>
              <Ionicons name="play-circle-outline" size={11} color={Colors.warning} />
              <Text style={s.startedTxt}>
                {slot.startedAgo === 0 ? tr("התחיל כרגע") : tr("התחיל לפני {{m}} דק׳", { m: slot.startedAgo })}
              </Text>
            </View>
          )}
          {countdown !== '' && (
            <View style={[s.countdownBadge, isVeryClose && { backgroundColor: color + '18', borderColor: color }]}>
              <Ionicons name="time-outline" size={11}
                color={isVeryClose ? color : Colors.textMuted} />
              <Text style={[s.countdownTxt, isVeryClose && { color, fontWeight: '800' }]}>
                {countdown}
              </Text>
            </View>
          )}

          {/* Flagged, never filtered out. The distance is a straight
              line and the estimate can be wrong — the congregant may
              know a shortcut, or be driving. Warning respects that;
              hiding the row would not. */}
          {reach.kind === 'late' && (
            <View style={s.reachLate}>
              <Ionicons name="alert-circle-outline" size={11} color={Colors.danger} />
              <Text style={s.reachLateTxt}>{tr("לא תספיק")}</Text>
            </View>
          )}
          {reach.kind === 'drive-only' && (
            <View style={s.reachTight}>
              <Ionicons name="car-outline" size={11} color={Colors.warning} />
              <Text style={s.reachTightTxt}>{tr("ברכב בלבד")}</Text>
            </View>
          )}
          {reach.kind === 'walk-tight' && (
            <View style={s.reachTight}>
              <Ionicons name="walk-outline" size={11} color={Colors.warning} />
              <Text style={s.reachTightTxt}>{tr("בקושי תספיק")}</Text>
            </View>
          )}
        </View>
      </View>

      <Ionicons name={fwdIcon(true)} size={16} color={Colors.textMuted}
        style={{ marginRight: 4 }} />
    </TouchableOpacity>
  );
});

/**
 * Narrowing presets, not a slider.
 *
 * Every other control on this screen is a chip — prayer type, nusach,
 * neighbourhood, sort — and nobody picking a walking distance needs 1.3km. A
 * handful of round numbers is faster to hit on a phone and says what it means.
 */
const RADIUS_OPTIONS: { key: string; label: string; km: number | null }[] = [
  { key: 'r500', get label() { return tr("500 מ׳"); },  km: 0.5 },
  { key: 'r1',   get label() { return tr("1 ק״מ"); },   km: 1 },
  { key: 'r2',   get label() { return tr("2 ק״מ"); },   km: 2 },
];

const WINDOW_OPTIONS: { key: string; label: string; min: number | null }[] = [
  { key: 'w60',  get label() { return tr("בשעה הקרובה"); },   min: 60 },
  { key: 'w180', get label() { return tr("ב-3 השעות"); },     min: 180 },
];

export default function PrayerTimesScreen() {
  useAnalyticsTrack('prayer_times');
  const cityId = useCityId();
  const { top } = useSafeAreaInsets();
  const { synagogues, loading } = useSynagoguesFeed();
  const zmanimFor = useSynagogueZmanim(cityId);
  const { prefs } = usePreferences();
  const { favorites } = useFavorites();
  const allShivaHouses = useShivaHouses(cityId);
  const shivaHouses = useMemo(() => (prefs.shivaMinyanim ? allShivaHouses : []), [prefs.shivaMinyanim, allShivaHouses]);
  const navigation = useNavigation<any>();

  const [sort,         setSort]         = useState<'earliest' | 'closest'>('earliest');
  const [userLoc,      setUserLoc]      = useState<{ lat: number; lon: number } | null>(null);
  const [locLoading,   setLocLoading]   = useState(false);
  const [manualFilter, setManualFilter] = useState<'all' | PrayerType | null>(null);
  const [subFilters,   setSubFilters]   = useState<Record<string, string[]>>({ nusach: [], neighborhood: [] });
  const [nowMin,       setNowMin]       = useState(nowInMinutes());
  const [viewDay,      setViewDay]      = useState<'today' | 'tomorrow'>('today');
  const [radiusKm,     setRadiusKm]     = useState<number | null>(null);
  const [windowMin,    setWindowMin]    = useState<number | null>(null);
  const [narrowOpen,   setNarrowOpen]   = useState(false);
  const narrowActive = radiusKm !== null || windowMin !== null;

  // Tick every minute to refresh countdowns
  useEffect(() => {
    const id = setInterval(() => setNowMin(nowInMinutes()), 60_000);
    return () => clearInterval(id);
  }, []);

  /**
   * Fetch position on mount when permission is ALREADY granted.
   *
   * Distances used to matter only to the "קרוב" sort, so they were fetched only
   * when that sort was chosen. The travel-time flags changed that: they belong
   * to the TIME-sorted view — "can I still get there" is the question you ask
   * while reading a list ordered by when things start — so gating them behind a
   * sort nobody taps made them invisible in the one place they were built for.
   *
   * Deliberately getForegroundPermissionsAsync, not request: throwing a
   * permission dialog at someone the moment they open a prayer-times list, for
   * something they never asked for, is how apps teach people to hit "deny".
   * If permission isn't granted the screen works exactly as before, and tapping
   * "קרוב" still asks properly.
   */
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== 'granted') return;
        // Nobody asked for this read, so it must not open Android's "location accuracy" dialog.
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          mayShowUserSettingsDialog: false,
        });
        if (live) setUserLoc({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      } catch {
        // Distances simply stay hidden — the screen is fully usable without them.
      }
    })();
    return () => { live = false; };
  }, []);

  async function requestLocation() {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(tr("הרשאת מיקום"), tr("כדי למיין לפי מרחק, יש לאפשר גישה למיקום בהגדרות"));
        setSort('earliest');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setUserLoc({ lat: pos.coords.latitude, lon: pos.coords.longitude });
    } catch {
      Alert.alert(tr("שגיאה"), tr("לא ניתן לקבל מיקום"));
      setSort('earliest');
    } finally {
      setLocLoading(false);
    }
  }

  function handleSort(s: 'earliest' | 'closest') {
    setSort(s);
    if (s === 'closest' && !userLoc) requestLocation();
  }

  // Build flat list of prayer slots for the active day
  const allSlots = useMemo<PrayerSlot[]>(() => {
    const dayNum = viewDay === 'today' ? todayDayNumber() : tomorrowDayNumber();
    const isTomorrow = viewDay === 'tomorrow';
    const day = new Date();
    if (isTomorrow) day.setDate(day.getDate() + 1);
    const slots: PrayerSlot[] = [];
    for (const syn of synagogues) {
      // Each shul's own method (else the city's), on the day being viewed.
      const zmanim = zmanimFor(syn, day);
      const distKm = userLoc && syn.latitude && syn.longitude
        ? haversineKm(userLoc.lat, userLoc.lon, syn.latitude, syn.longitude)
        : null;
      const ws = syn.weeklySchedule;
      // Cancelled minyanim (trip, etc.) drop out of the list for that day.
      const cancelledOn = exceptionsOn(syn.scheduleExceptions, day);
      // Friday's mincha is on the Shabbat board; a shul may have only that.
      if (dayNum === 6) {
        const seen = new Set<string>();
        for (const slot of fridayMinchaSlots(syn.shabbatSchedule, day)) {
          const resolvedTime = resolveSlotTime(slot, zmanim);
          const minutes = parseTimeToMinutes(resolvedTime);
          if (!resolvedTime || minutes < 0 || seen.has(resolvedTime)) continue;
          if (findCancellation('mincha', slot, resolvedTime, cancelledOn)) continue;
          seen.add(resolvedTime);
          slots.push({
            synagogue: syn, type: 'mincha', time: resolvedTime, timeMinutes: minutes,
            distanceKm: distKm, ...slotTiming('mincha', minutes, nowMin, isTomorrow), erevShabbat: true,
          });
        }
      }
      if (!ws) continue;
      for (const type of ['shacharit', 'mincha', 'maariv'] as PrayerType[]) {
        const running = (ws[type] ?? [])
          .filter((slot) => slotRunsOnDay(slot, dayNum, day) && slotRunsInSeason(slot, day))
          // Temporary minyanim can be switched off, except at a favourite shul.
          .filter((slot) => !slot.dates?.length || prefs.temporaryMinyanim || !!favorites[syn.id])
          .map((slot) => ({ slot, time: resolveSlotTime(slot, zmanim) }))
          .filter((e) => e.time && !findCancellation(type, e.slot, e.time, cancelledOn));
        // A netz minyan the gabbai marked as merging with a nearby one.
        for (const { slot, time: resolvedTime } of dropMergedMinyanim(running)) {
          const minutes = parseTimeToMinutes(resolvedTime);
          if (minutes < 0) continue;
          // Already listed from the erev Shabbat board at the same time.
          if (dayNum === 6 && type === 'mincha' &&
              slots.some((x) => x.erevShabbat && x.synagogue.id === syn.id && x.time === resolvedTime)) continue;
          slots.push({
            synagogue: syn, type, time: resolvedTime, timeMinutes: minutes,
            distanceKm: distKm, temporary: !!slot.dates?.length,
            ...slotTiming(type, minutes, nowMin, isTomorrow), // tomorrow's slots are never "past"
          });
        }
      }
    }
    for (const house of shivaHouses) {
      const place = shivaAsPlace(house);
      const distKm = userLoc && house.latitude && house.longitude
        ? haversineKm(userLoc.lat, userLoc.lon, house.latitude, house.longitude)
        : null;
      for (const { prayer, time } of shivaMinyanimOn(house, day)) {
        const minutes = parseTimeToMinutes(time);
        if (minutes < 0) continue;
        slots.push({
          synagogue: place, type: prayer, time, timeMinutes: minutes, distanceKm: distKm,
          temporary: true, ...slotTiming(prayer, minutes, nowMin, isTomorrow),
        });
      }
    }
    return slots;
  }, [synagogues, shivaHouses, userLoc, nowMin, zmanimFor, viewDay, prefs.temporaryMinyanim, favorites]);

  // Auto-advance to tomorrow once all of today's prayers are past
  const todayAllDone = useMemo(
    () => viewDay === 'today' && allSlots.length > 0 && allSlots.every((s) => s.isPast),
    [viewDay, allSlots],
  );
  useEffect(() => {
    if (todayAllDone) {
      setViewDay('tomorrow');
      setManualFilter(null);
    }
  }, [todayAllDone]);

  // Auto-select the prayer type that has upcoming prayers
  const smartFilter = useMemo<'all' | PrayerType>(() => {
    for (const type of ['shacharit', 'mincha', 'maariv'] as PrayerType[]) {
      if (allSlots.some((s) => s.type === type && !s.isPast)) return type;
    }
    return 'all';
  }, [allSlots]);

  // Clear manual override when the auto filter advances to the next prayer type
  useEffect(() => {
    setManualFilter(null);
  }, [smartFilter]);

  const filter = manualFilter ?? smartFilter;

  // Build available nusach and neighborhood values from synagogues in today's slots
  const availableNusachim = useMemo(() => {
    const set = new Set<string>();
    synagogues.forEach((syn) => synNusachValues(syn).forEach((v) => set.add(v)));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'he'));
  }, [synagogues]);

  const availableNeighborhoods = useMemo(() => {
    const set = new Set<string>();
    synagogues.forEach((syn) => { if (syn.neighborhood) set.add(syn.neighborhood); });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'he'));
  }, [synagogues]);

  // Only show prayer types that have upcoming (non-past) slots
  const availablePrayerTypes = useMemo(() =>
    (['shacharit', 'mincha', 'maariv'] as PrayerType[]).filter(
      (t) => allSlots.some((s) => s.type === t && !s.isPast)
    ), [allSlots]);

  const selNusach       = subFilters.nusach;
  const selNeighborhood = subFilters.neighborhood;

  // Everything the existing filters allow, before radius and time window. Kept
  // separate so the screen can say how many those two removed rather than
  // leaving someone to wonder where the rest went.
  const matching = useMemo(() => allSlots
    .filter((s) => !s.isPast)
    .filter((s) => filter === 'all' || s.type === filter)
    .filter((s) => selNusach.length === 0 || synNusachValues(s.synagogue).some((n) => selNusach.includes(n)))
    .filter((s) => selNeighborhood.length === 0 || selNeighborhood.includes(s.synagogue.neighborhood ?? '')),
    [allSlots, filter, selNusach, selNeighborhood]);

  const sorted = useMemo(() => {
    const list = matching
      // A synagogue with no coordinates is not far away, it is unknown — so a
      // radius narrows to what it can judge and leaves the rest visible rather
      // than hiding the one next door.
      .filter((s) => radiusKm === null || s.distanceKm === null || s.distanceKm <= radiusKm)
      // Meaningless on tomorrow's list, where everything is hours out.
      .filter((s) => windowMin === null || viewDay === 'tomorrow' || (s.timeMinutes - nowMin) <= windowMin);
    return [...list].sort((a, b) => {
      if (sort === 'closest' && a.distanceKm !== null && b.distanceKm !== null) {
        if (Math.abs(a.distanceKm - b.distanceKm) > 0.01) return a.distanceKm - b.distanceKm;
      }
      return a.timeMinutes - b.timeMinutes;
    });
  }, [matching, sort, radiusKm, windowMin, viewDay, nowMin]);

  // Stable identities, or React.memo on the row never holds.
  const slotKey = useCallback(
    (slot: PrayerSlot, i: number) => `${slot.synagogue.id}-${slot.type}-${slot.time}-${i}`,
    [],
  );
  const openSyn = useCallback(
    (syn: Synagogue) => syn.id.startsWith(SHIVA_ID_PREFIX)
      ? navigation.navigate('Mourning')
      : navigation.navigate('SynagogueDetail', { synagogue: syn }),
    [navigation],
  );
  const renderSlot = useCallback(
    ({ item }: { item: PrayerSlot }) => (
      <PrayerSlotRow slot={item} nowMin={nowMin} viewDay={viewDay} onOpen={openSyn} />
    ),
    [nowMin, viewDay, openSyn],
  );

  return (
    <View style={s.container}>
      {/* Header */}
      <ScreenHeader
        color={Colors.primary}
        title={tr("תפילות")}
        subtitle={viewDay === 'today'
          ? tr("יום {{p0}} · {{p1}}", { p0: hebrewDayOfWeek(), p1: currentTimeString() })
          : tr("מחר · יום {{p0}}", { p0: tomorrowDayOfWeek() })}
      />

      <FilterBar
        toggleSlot={
          /* Day toggle */
          <View style={s.dayToggle}>
            <TouchableOpacity
              style={[s.dayBtn, viewDay === 'today' && s.dayBtnActive]}
              onPress={() => { setViewDay('today'); setManualFilter(null); }}
            >
              <Text style={[s.dayBtnTxt, viewDay === 'today' && s.dayBtnTxtActive]}>{tr("היום")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.dayBtn, viewDay === 'tomorrow' && s.dayBtnActive]}
              onPress={() => { setViewDay('tomorrow'); setManualFilter(null); }}
            >
              <Text style={[s.dayBtnTxt, viewDay === 'tomorrow' && s.dayBtnTxtActive]}>{tr("מחר")}</Text>
            </TouchableOpacity>
          </View>
        }
        values={{
          prayer:       filter === 'all' ? [] : [filter],
          nusach:       selNusach,
          neighborhood: selNeighborhood,
        }}
        onChange={(key, val) => {
          if (key === 'prayer') {
            if (val.length === 0) setManualFilter('all');
            else { const v = val[0] as PrayerType; setManualFilter(v === smartFilter ? null : v); }
          } else {
            setSubFilters((p) => ({ ...p, [key]: val }));
          }
        }}
        filters={[
          {
            key: 'prayer',
            label: tr("תפילה"),
            options: availablePrayerTypes.map((t) => ({ key: t, label: PRAYER_HE[t] })),
            multiSelect: false,
            activeColor: filter !== 'all' ? PRAYER_COLOR[filter as PrayerType] : Colors.primary,
          },
          {
            key: 'nusach',
            label: tr("נוסח"),
            options: availableNusachim.map((n) => ({ key: n, label: n })),
            activeColor: Colors.primary,
          },
          ...(availableNeighborhoods.length > 0 ? [{
            key: 'neighborhood',
            label: tr("שכונה"),
            options: availableNeighborhoods.map((n) => ({ key: n, label: n })),
            activeColor: Colors.kosher,
          }] : []),
        ]}
        sortSlot={
          <View style={s.sortGroup}>
            <TouchableOpacity style={[s.sortBtn, sort === 'earliest' && s.sortBtnActive]} onPress={() => handleSort('earliest')}>
              <Ionicons name="timer-outline" size={14} color={sort === 'earliest' ? Colors.white : Colors.primary} />
              <Text style={[s.sortTxt, sort === 'earliest' && s.sortTxtActive]}>{tr("מוקדם")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.sortBtn, sort === 'closest' && s.sortBtnActive]} onPress={() => handleSort('closest')}>
              {locLoading
                ? <ActivityIndicator size="small" color={sort === 'closest' ? Colors.white : Colors.primary} />
                : <Ionicons name="navigate-outline" size={14} color={sort === 'closest' ? Colors.white : Colors.primary} />}
              <Text style={[s.sortTxt, sort === 'closest' && s.sortTxtActive]}>{tr("קרוב")}</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* ── Narrowing: how far, and how soon ──────────────────────────────── */}
      {/* Collapsed by default. Two rows of chips sitting permanently above the
          list would cost it two rows on every visit, to serve a question most
          visits do not ask — and this screen is the list. While a narrowing is
          on, the toggle itself reads "12 מתוך 47", so a shortened list is never
          unexplained just because the controls are folded away. */}
      <TouchableOpacity
        style={[s.narrowToggle, narrowActive && s.narrowToggleOn]}
        onPress={() => setNarrowOpen((v) => !v)}
        activeOpacity={0.8}
      >
        <Ionicons name="options-outline" size={14}
          color={narrowActive ? Colors.primary : Colors.textSecondary} />
        <Text style={[s.narrowToggleTxt, narrowActive && s.narrowToggleTxtOn]}>
          {narrowActive ? tr("{{length}} מתוך {{length_}}", { length: sorted.length, length_: matching.length }) : tr("צמצום")}
        </Text>
        <Ionicons name={narrowOpen ? 'chevron-up' : 'chevron-down'} size={13}
          color={narrowActive ? Colors.primary : Colors.textMuted} />
      </TouchableOpacity>

      {narrowOpen && (
      <View style={s.narrowRow}>
        {RADIUS_OPTIONS.map((o) => {
          const active = radiusKm === o.km;
          return (
            <TouchableOpacity
              key={o.key}
              style={[s.narrowChip, active && s.narrowChipOn]}
              onPress={() => {
                setRadiusKm(active ? null : o.km);
                // Same prompt the "קרוב" sort uses — a radius without a
                // location would silently match nothing.
                if (!active && !userLoc) requestLocation();
              }}
            >
              <Ionicons name="navigate-outline" size={12}
                color={active ? Colors.white : Colors.primary} />
              <Text style={[s.narrowChipTxt, active && s.narrowChipTxtOn]}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
        {viewDay === 'today' && WINDOW_OPTIONS.map((o) => {
          const active = windowMin === o.min;
          return (
            <TouchableOpacity
              key={o.key}
              style={[s.narrowChip, active && s.narrowChipOn]}
              onPress={() => setWindowMin(active ? null : o.min)}
            >
              <Ionicons name="time-outline" size={12}
                color={active ? Colors.white : Colors.primary} />
              <Text style={[s.narrowChipTxt, active && s.narrowChipTxtOn]}>{o.label}</Text>
            </TouchableOpacity>
          );
        })}
        {narrowActive && (
          <TouchableOpacity style={s.narrowClear} onPress={() => { setRadiusKm(null); setWindowMin(null); }}>
            <Ionicons name="close" size={12} color={Colors.textSecondary} />
            <Text style={s.narrowClearTxt}>{tr("נקה")}</Text>
          </TouchableOpacity>
        )}
      </View>
      )}

      {/* List */}
      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} size="large" />
      ) : sorted.length === 0 ? (
        <View style={s.emptyState}>
          {/* An empty list because the narrowing chips are set is a different
              thing from a day whose prayers are over, and saying the wrong one
              sends someone away believing there is nothing left. */}
          {matching.length > 0 ? (
            <>
              <Ionicons name="funnel-outline" size={52} color={Colors.textMuted} />
              <Text style={s.emptyTitle}>{tr("אין תפילות בטווח שנבחר")}</Text>
              <Text style={s.emptySubtitle}>
                {tr("{{length}} תפילות נמצאו מחוץ לטווח", { length: matching.length })}
              </Text>
              <TouchableOpacity
                style={s.clearNarrowBtn}
                onPress={() => { setRadiusKm(null); setWindowMin(null); }}
              >
                <Ionicons name="close-circle-outline" size={15} color={Colors.primary} />
                <Text style={s.clearNarrowTxt}>{tr("הצג הכל")}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Ionicons name="moon-outline" size={52} color={Colors.textMuted} />
              <Text style={s.emptyTitle}>
                {viewDay === 'today' ? tr("כל התפילות הסתיימו") : tr("אין תפילות למחר")}
              </Text>
              <Text style={s.emptySubtitle}>
                {viewDay === 'today' ? tr("לא נותרו תפילות להיום") : tr("לא נמצאו זמני תפילה ליום זה")}
              </Text>
            </>
          )}
        </View>
      ) : (
        <FlatList
          data={sorted}
          keyExtractor={slotKey}
          renderItem={renderSlot}
          contentContainerStyle={{ padding: Spacing.md }}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
        />
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container:    { flex: 1, backgroundColor: Colors.background },
  slotCount:    { fontSize: 13, color: 'rgba(255,255,255,0.7)', fontWeight: '600' },

  dayToggle:      { flexDirection: 'row', borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.primary, overflow: 'hidden' },
  dayBtn:         { paddingHorizontal: 14, paddingVertical: 5 },
  dayBtnActive:   { backgroundColor: Colors.primary },
  dayBtnTxt:      { fontSize: 13, fontWeight: '700', color: Colors.primary },
  dayBtnTxtActive:{ color: Colors.white },

  sortGroup:    { flexDirection: 'row', borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.primary, overflow: 'hidden' },
  sortBtn:      { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 7 },
  sortBtnActive:{ backgroundColor: Colors.primary },
  sortTxt:      { fontSize: 12, fontWeight: '700', color: Colors.primary },
  sortTxtActive:{ color: Colors.white },

  emptyState:   { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md },
  emptyTitle:   { fontSize: 18, fontWeight: '700', color: Colors.textSecondary },
  emptySubtitle:{ fontSize: 14, color: Colors.textMuted },

  card:         { ...CardShellFlush, flexDirection: 'row', alignItems: 'center' },
  colorBar:     { width: 4, alignSelf: 'stretch' },
  narrowToggle:   { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 5, marginHorizontal: Spacing.md, marginTop: Spacing.sm, paddingHorizontal: 10, paddingVertical: 5, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border },
  narrowToggleOn:   { borderColor: Colors.primary + '66', backgroundColor: Colors.primary + '10' },
  narrowToggleTxt:  { fontSize: 12, fontWeight: '600', color: Colors.textSecondary },
  narrowToggleTxtOn:{ color: Colors.primary },
  narrowClear:    { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 5 },
  narrowClearTxt: { fontSize: 12, fontWeight: '600', color: Colors.textSecondary },
  narrowRow:    { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  narrowChip:   { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: Colors.primary + '55', borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 5 },
  narrowChipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  narrowChipTxt:   { fontSize: 12, fontWeight: '600', color: Colors.primary },
  narrowChipTxtOn: { color: Colors.white },
  clearNarrowBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: Spacing.md, borderWidth: 1, borderColor: Colors.primary + '55', borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 7 },
  clearNarrowTxt: { fontSize: 13, fontWeight: '600', color: Colors.primary },
  cardBody:     { flex: 1, paddingHorizontal: Spacing.sm, paddingVertical: 10, gap: 4 },

  cardTop:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  synName:      { flex: 1, fontSize: 15, fontWeight: '700', color: Colors.text },
  prayerChip:   { borderRadius: Radius.full, paddingHorizontal: 9, paddingVertical: 2, borderWidth: 1 },
  prayerChipTxt:{ fontSize: 11, fontWeight: '700' },

  cardMid:      { flexDirection: 'row', alignItems: 'center', gap: 3 },
  synAddr:      { flex: 1, fontSize: 11, color: Colors.textMuted },
  distTxt:      { fontSize: 11, fontWeight: '700', color: Colors.primary },

  // Wraps: time + countdown + a reach badge run wider than a phone card.
  cardBottom:   { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 6, marginTop: 2 },
  timeText:     { fontSize: 22, fontWeight: '800', letterSpacing: 0.5 },
  countdownBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.full, backgroundColor: Colors.background, borderWidth: 1, borderColor: Colors.border },
  countdownTxt: { fontSize: 12, color: Colors.textSecondary, fontWeight: '600' },

  travelRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  travelTxt: { fontSize: 11.5, color: Colors.textSecondary, fontWeight: '600' },
  travelTxtOff: { color: Colors.textMuted, textDecorationLine: 'line-through' },
  travelSep: { fontSize: 11.5, color: Colors.border, marginHorizontal: 2 },

  startedBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.full,
    backgroundColor: Colors.warning + '14', borderWidth: 1, borderColor: Colors.warning + '55',
  },
  startedTxt: { fontSize: 11.5, color: Colors.warning, fontWeight: '700' },

  reachLate: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.full,
    backgroundColor: Colors.danger + '14', borderWidth: 1, borderColor: Colors.danger + '55',
  },
  reachLateTxt: { fontSize: 11.5, color: Colors.danger, fontWeight: '700' },

  reachTight: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: Radius.full,
    backgroundColor: Colors.warning + '14', borderWidth: 1, borderColor: Colors.warning + '55',
  },
  reachTightTxt: { fontSize: 11.5, color: Colors.warning, fontWeight: '700' },
});
