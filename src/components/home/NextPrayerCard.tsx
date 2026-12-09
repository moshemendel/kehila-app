import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useSynagogueZmanim } from '../../hooks/useSynagogueZmanim';
import { useCityId } from '../../hooks/useCityId';
import {
  getNextPrayerTodayOrTomorrow, formatPrayerLabel, parseTimeToMinutes,
} from '../../utils/prayerUtils';
import { Colors, Spacing } from '../../utils/theme';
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
  const zmanimFor = useSynagogueZmanim(useCityId());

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
      const prayer = getNextPrayerTodayOrTomorrow(syn.weeklySchedule, syn.shabbatSchedule, zmanimFor(syn), syn.scheduleExceptions);
      if (!prayer || parseTimeToMinutes(prayer.nextTime) < 0) continue;
      if (!best || rank(prayer) < rank(best.prayer)) {
        best = { syn, prayer };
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
  }, [synagogues, zmanimFor, tick]);

  if (loading) return <ActivityIndicator color={Colors.primary} style={{ marginVertical: Spacing.lg }} />;
  if (!nextPrayer || !earliestSyn) return null;

  const accent = prayerAccent(nextPrayer.type);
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
    </HomeCardShell>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 4 },
});
