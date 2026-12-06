import React, { useMemo } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { useAuth } from '../../context/AuthContext';
import { useSynagogueZmanim } from '../../hooks/useSynagogueZmanim';
import { useCityId } from '../../hooks/useCityId';
import {
  parseTimeToMinutes, minutesToDisplay, nowInMinutes, todayDayNumber,
} from '../../utils/prayerUtils';
import { collectCityShiurim, collectCityFrameworks, audienceFits, defaultAudienceFor } from '../../utils/shiurim';
import { useCity } from '../../hooks/useCity';
import { HOME_CARDS } from '../../utils/homeCards';
import HomeCardShell, { HomeCardProps, HomeCardRow, homeCardText } from './HomeCardShell';
import { tr } from '../../i18n/tr';

const MAX_ROWS = 3;

/**
 * The next shiurim still ahead today, filtered to the account's audience as the
 * shiurim screen is when it opens.
 */
export default function ShiurimCard({ tick, onLongPress }: HomeCardProps & { tick: number }) {
  const navigation = useNavigation<any>();
  const { synagogues, loading, synced, error } = useSynagoguesFeed();
  const { appUser } = useAuth();
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const zmanimFor = useSynagogueZmanim(cityId);
  const audience = defaultAudienceFor(appUser?.gender);
  const { title, color } = HOME_CARDS.Shiurim;

  const all = useMemo(
    () => collectCityShiurim(synagogues, parseTimeToMinutes, (syn) => zmanimFor(syn)),
    [synagogues, zmanimFor],
  );

  const frameworkCount = useMemo(
    () => collectCityFrameworks(synagogues, parseTimeToMinutes).length,
    [synagogues],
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

  // An empty list is only an answer once it is complete: the stored copy may
  // lack a new shiur, and a shiur set by a zman needs the city to be loaded.
  const pending = loading || !city || (!synced && !error);

  return (
    <HomeCardShell
      color={color}
      caption={title}
      onPress={() => navigation.navigate('Shiurim')}
      onLongPress={onLongPress}
    >
      {upcoming.length === 0 ? (
        <Text style={homeCardText.detail}>{pending ? tr("טוען נתונים…") : tr("אין עוד שיעורים היום")}</Text>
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
      {frameworkCount > 0 && (
        <TouchableOpacity
          onPress={() => navigation.navigate('Shiurim', { tab: 'frameworks' })}
          onLongPress={onLongPress}
          activeOpacity={0.7}
          style={{ marginTop: 6 }}
        >
          <Text style={[homeCardText.detail, { color, fontWeight: '700' }]}>
            {tr("כוללים ומדרשיות")} ({frameworkCount}) ›
          </Text>
        </TouchableOpacity>
      )}
    </HomeCardShell>
  );
}
