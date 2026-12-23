import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as Location from 'expo-location';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useSynagogueZmanim } from '../../hooks/useSynagogueZmanim';
import { useCityId } from '../../hooks/useCityId';
import {
  getNextPrayerTodayOrTomorrow, formatPrayerLabel, parseTimeToMinutes,
  israelNow, nowInMinutes, STARTED_GRACE_MIN, withoutDatedSlots,
} from '../../utils/prayerUtils';
import { useShivaHouses } from '../../hooks/useShivaHouses';
import { usePreferences } from '../../context/PreferencesContext';
import { useFavorites } from '../../context/FavoritesContext';
import { shivaAsPlace, shivaMinyanimOn } from '../../utils/shiva';
import { Colors, Spacing } from '../../utils/theme';
import { haversineKm, walkingMinutes, drivingMinutes, formatMinutes } from '../../utils/travel';
import HomeCardShell, { HomeCardProps, homeCardText } from './HomeCardShell';
import { tr } from '../../i18n/tr';

function prayerAccent(type: string): string {
  if (type === 'shacharit') return Colors.shacharit;
  if (type === 'maariv')    return Colors.maariv;
  return Colors.primary;
}

/** The next minyan anywhere in the city. */
export default function NextPrayerCard({ tick, onLongPress }: HomeCardProps & { tick: number }) {
  const navigation = useNavigation<any>();
  const { synagogues, loading } = useSynagoguesFeed();
  const cityId = useCityId();
  const zmanimFor = useSynagogueZmanim(cityId);
  const { prefs } = usePreferences();
  const { favorites } = useFavorites();
  const allShivaHouses = useShivaHouses(cityId);
  const shivaHouses = useMemo(() => (prefs.shivaMinyanim ? allShivaHouses : []), [prefs.shivaMinyanim, allShivaHouses]);
  const [userLoc, setUserLoc] = useState<{ lat: number; lon: number } | null>(null);

  // Position only when permission is already granted — the card never asks. Used
  // just to say how far a minyan that has already begun is.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== 'granted') return;
        const pos = (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 }))
          ?? await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
            mayShowUserSettingsDialog: false,
          });
        if (live) setUserLoc({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      } catch {
        // No distance shown; the card works without it.
      }
    })();
    return () => { live = false; };
  }, []);

  // Today's earliest remaining prayer in the city; once every shul is done
  // for the day, tomorrow's earliest, flagged — so the card shows "מחר
  // שחרית 06:30" after the last ma'ariv instead of disappearing. That matters
  // most after Shabbat: the app reopens on the Shabbat date, and a shul with
  // no Shabbat board has nothing left that night. Each shul's Shabbat board
  // is passed now, so one that does list a ma'ariv after Shabbat counts.
  const { earliestSyn, nextPrayer } = useMemo(() => {
    let best: {
      syn: typeof synagogues[0];
      prayer: NonNullable<ReturnType<typeof getNextPrayerTodayOrTomorrow>>;
    } | null = null;
    // Any of today's beats all of tomorrow's.
    const rank = (p: { nextTime: string; tomorrow: boolean }) =>
      parseTimeToMinutes(p.nextTime) + (p.tomorrow ? 1440 : 0);

    for (const syn of synagogues) {
      const board = prefs.temporaryMinyanim || favorites[syn.id]
        ? syn.weeklySchedule : withoutDatedSlots(syn.weeklySchedule);
      const prayer = getNextPrayerTodayOrTomorrow(board, syn.shabbatSchedule, zmanimFor(syn), syn.scheduleExceptions, true);
      if (!prayer || parseTimeToMinutes(prayer.nextTime) < 0) continue;
      if (!best || rank(prayer) < rank(best.prayer)) {
        best = { syn, prayer };
      }
    }
    // A mourner's home may hold the next minyan.
    const day = israelNow();
    const nowMin = nowInMinutes();
    for (const house of shivaHouses) {
      for (const tomorrow of [false, true]) {
        const date = new Date(day);
        if (tomorrow) date.setDate(date.getDate() + 1);
        for (const { prayer, time } of shivaMinyanimOn(house, date)) {
          const at = parseTimeToMinutes(time);
          const ago = nowMin - at;
          const started = !tomorrow && ago >= 0 && ago < STARTED_GRACE_MIN[prayer] ? ago : undefined;
          if (at < 0 || (!tomorrow && ago >= 0 && started === undefined)) continue;
          const candidate = { type: prayer, nextTime: time, tomorrow, startedAgo: started };
          if (!best || rank(candidate) < rank(best.prayer)) best = { syn: shivaAsPlace(house), prayer: candidate };
        }
      }
    }
    return {
      earliestSyn: best?.syn   ?? null,
      nextPrayer:  best?.prayer ?? null,
    };
  // `tick` (the home screen's 30-second interval) isn't read in the body — it's
  // a dependency purely to force recomputation as time passes. Without it,
  // the next-prayer lookup's internal `now` only re-evaluates when synagogues or
  // zmanimFor happen to change, so a prayer time that's already passed
  // would keep showing as "next" indefinitely while the app sits open.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synagogues, shivaHouses, zmanimFor, tick, prefs.temporaryMinyanim, favorites]);

  if (loading) return <ActivityIndicator color={Colors.primary} style={{ marginVertical: Spacing.lg }} />;
  if (!nextPrayer || !earliestSyn) return null;

  const accent = prayerAccent(nextPrayer.type);
  const started = nextPrayer.startedAgo !== undefined;
  const km = started && userLoc && earliestSyn.latitude && earliestSyn.longitude
    ? haversineKm(userLoc.lat, userLoc.lon, earliestSyn.latitude, earliestSyn.longitude)
    : null;
  return (
    <HomeCardShell
      color={accent}
      caption={nextPrayer.tomorrow ? tr("התפילה הבאה · מחר") : tr("התפילה הבאה")}
      onPress={() => navigation.navigate('PrayerTimes')}
      onLongPress={onLongPress}
    >
      <View style={s.row}>
        <Text style={[homeCardText.big, { color: accent }]}>
          {formatPrayerLabel(nextPrayer.type)}
        </Text>
        <Text style={homeCardText.time}>{nextPrayer.nextTime}</Text>
      </View>
      <Text style={homeCardText.detail} numberOfLines={1}>{earliestSyn.name}</Text>
      {started && (
        <Text style={[homeCardText.detail, { color: Colors.warning, fontWeight: '700' }]} numberOfLines={1}>
          {(nextPrayer.startedAgo === 0 ? tr("התחיל כרגע") : tr("התחיל לפני {{m}} דק׳", { m: nextPrayer.startedAgo }))
            + (km !== null
              ? ` · ${tr("בהליכה {{w}} · ברכב {{d}}", { w: formatMinutes(walkingMinutes(km)), d: formatMinutes(drivingMinutes(km)) })}`
              : '')}
        </Text>
      )}
    </HomeCardShell>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 4 },
});
