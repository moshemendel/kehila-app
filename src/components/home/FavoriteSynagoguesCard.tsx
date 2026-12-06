import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useFavorites } from '../../context/FavoritesContext';
import { useSynagogueZmanim } from '../../hooks/useSynagogueZmanim';
import { useCityId } from '../../hooks/useCityId';
import {
  getNextPrayerTodayOrTomorrow, formatPrayerLabel, parseTimeToMinutes,
} from '../../utils/prayerUtils';
import type { Synagogue } from '../../types';
import { HOME_CARDS } from '../../utils/homeCards';
import HomeCardShell, { HomeCardProps, HomeCardRow, homeCardText } from './HomeCardShell';
import { tr } from '../../i18n/tr';

const MAX_ROWS = 3;

/** Whether any prayer time is set by a zman, and so unreadable without the day's zmanim. */
function hasAnchoredPrayers({ weeklySchedule: week, shabbatSchedule: shabbat }: Synagogue): boolean {
  return [
    week?.shacharit, week?.mincha, week?.maariv,
    shabbat?.minchaFriday, shabbat?.shacharit, shabbat?.mincha, shabbat?.maariv,
  ].some((slots) => slots?.some((slot) => slot.anchor));
}

/** The starred shuls, soonest minyan first. */
export default function FavoriteSynagoguesCard({ tick, onLongPress }: HomeCardProps & { tick: number }) {
  const navigation = useNavigation<any>();
  const { synagogues, loading } = useSynagoguesFeed();
  const { isFavorite } = useFavorites();
  const zmanimFor = useSynagogueZmanim(useCityId());
  const { title, color } = HOME_CARDS.Synagogues;

  const rows = useMemo(() => {
    // Today's, then tomorrow's, then shuls with no published time.
    const rank = (p: ReturnType<typeof getNextPrayerTodayOrTomorrow>) =>
      p ? parseTimeToMinutes(p.nextTime) + (p.tomorrow ? 1440 : 0) : Infinity;
    return synagogues
      .filter((syn) => isFavorite(syn.id))
      .map((syn) => {
        const zmanim = zmanimFor(syn);
        // No zmanim until the city loads. A shul that needs them would show a
        // later fixed minyan, or none, as though that were the answer.
        const pending = !zmanim && hasAnchoredPrayers(syn);
        return {
          syn,
          pending,
          prayer: pending
            ? null
            : getNextPrayerTodayOrTomorrow(syn.weeklySchedule, syn.shabbatSchedule, zmanim, syn.scheduleExceptions),
        };
      })
      .sort((a, b) => rank(a.prayer) - rank(b.prayer));
  // `tick` moves the clock on — see NextPrayerCard.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synagogues, isFavorite, zmanimFor, tick]);

  if (loading) return null;

  const hidden = rows.length - MAX_ROWS;
  return (
    <HomeCardShell
      color={color}
      caption={title}
      onPress={() => navigation.navigate('Synagogues')}
      onLongPress={onLongPress}
    >
      {rows.length === 0 ? (
        <Text style={homeCardText.detail}>{tr("סמנו בית כנסת כמועדף כדי לראות כאן את המניין הבא שלו")}</Text>
      ) : (
        rows.slice(0, MAX_ROWS).map(({ syn, prayer, pending }) => (
          <HomeCardRow
            key={syn.id}
            inline
            color={color}
            time={prayer?.nextTime ?? '—'}
            title={syn.name}
            detail={prayer
              ? `${formatPrayerLabel(prayer.type)}${prayer.tomorrow ? tr(" · מחר") : ''}`
              : pending ? tr("טוען נתונים…") : tr("אין זמני תפילה קרובים")}
            onPress={() => navigation.navigate('SynagogueDetail', { synagogue: syn })}
            onLongPress={onLongPress}
          />
        ))
      )}
      {hidden > 0 && <Text style={homeCardText.detail}>{tr("ועוד")}{' '}{hidden}</Text>}
    </HomeCardShell>
  );
}
