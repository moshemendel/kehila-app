import React, { useMemo } from 'react';
import { Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useAuth } from '../../context/AuthContext';
import { useSynagogueZmanim } from '../../hooks/useSynagogueZmanim';
import { useCityId } from '../../hooks/useCityId';
import {
  parseTimeToMinutes, minutesToDisplay, nowInMinutes, todayDayNumber,
} from '../../utils/prayerUtils';
import { collectCityShiurim, audienceFits, defaultAudienceFor } from '../../utils/shiurim';
import { HOME_CARDS } from '../../utils/homeCards';
import HomeCardShell, { HomeCardProps, HomeCardRow, homeCardText } from './HomeCardShell';

const MAX_ROWS = 3;

/**
 * The next shiurim still ahead today, filtered to the account's audience as the
 * shiurim screen is when it opens.
 */
export default function ShiurimCard({ tick, onLongPress }: HomeCardProps & { tick: number }) {
  const navigation = useNavigation<any>();
  const { synagogues, loading } = useSynagoguesFeed();
  const { appUser } = useAuth();
  const zmanimFor = useSynagogueZmanim(useCityId());
  const audience = defaultAudienceFor(appUser?.gender);
  const { title, color } = HOME_CARDS.Shiurim;

  const all = useMemo(
    () => collectCityShiurim(synagogues, parseTimeToMinutes, (syn) => zmanimFor(syn)),
    [synagogues, zmanimFor],
  );

  const upcoming = useMemo(() => {
    const day = todayDayNumber();
    const now = nowInMinutes();
    return all
      .filter((i) => i.days.includes(day) && i.timeMinutes > now)
      .filter((i) => !audience || audienceFits(i.audience, audience))
      .sort((a, b) => a.timeMinutes - b.timeMinutes)
      .slice(0, MAX_ROWS);
  // `tick` moves the clock on — see NextPrayerCard.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, audience, tick]);

  if (loading) return null;

  return (
    <HomeCardShell
      color={color}
      caption={title}
      onPress={() => navigation.navigate('Shiurim')}
      onLongPress={onLongPress}
    >
      {upcoming.length === 0 ? (
        <Text style={homeCardText.detail}>אין עוד שיעורים היום</Text>
      ) : (
        upcoming.map((i) => (
          <HomeCardRow
            key={i.key}
            color={color}
            time={minutesToDisplay(i.timeMinutes)}
            title={i.shiur.title}
            detail={[i.shiur.rabbi, i.synagogue.name].filter(Boolean).join(' · ')}
            onPress={() => navigation.navigate('SynagogueDetail', { synagogue: i.synagogue })}
            onLongPress={onLongPress}
          />
        ))
      )}
    </HomeCardShell>
  );
}
