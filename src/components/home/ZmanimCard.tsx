import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useResidentZmanim } from '../../hooks/useResidentZmanim';
import { minToStr, visibleZmanim, ZmanimResult } from '../../utils/zmanim';
import { getNextZmanKey, nextZmanCandidates, zmanRowLabel } from '../../utils/zmanimRows';
import { HOME_CARDS } from '../../utils/homeCards';
import { Colors } from '../../utils/theme';
import HomeCardShell, { HomeCardProps, homeCardText } from './HomeCardShell';
import { useTranslation } from 'react-i18next';

/**
 * The next time on the resident's zmanim screen; after the last one of the day,
 * tomorrow's first. Re-renders on useResidentZmanim's own minute tick.
 */
export default function ZmanimCard({ onLongPress }: HomeCardProps) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { zmanim, zmanimOn, settings, city, cityLoading } = useResidentZmanim();
  const { title, color } = HOME_CARDS.Zmanim;

  // Without the city the hook is still on its fallback point; saying so beats
  // showing another town's sunset, and beats a pinned card that vanishes.
  if (!city || !zmanim) {
    return (
      <HomeCardShell
        color={color}
        caption={title}
        onPress={() => navigation.navigate('Zmanim')}
        onLongPress={onLongPress}
      >
        <Text style={homeCardText.detail}>
          {cityLoading ? t('zman.loading') : t('zman.notLoaded')}
        </Text>
      </HomeCardShell>
    );
  }

  const visible = visibleZmanim(settings, city);
  let result: ZmanimResult = zmanim;
  let key = getNextZmanKey(zmanim, nextZmanCandidates(visible, zmanim));
  const tomorrow = key === null;
  if (key === null) {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    result = zmanimOn(date);
    key = nextZmanCandidates(visible, result).find((k) => (result[k] as number) > 0) ?? null;
  }
  if (key === null) return null;

  const isNetz = key === 'netz' || key === 'netzVatikin';
  const label = key === 'netzVatikin'
    ? t('zman.netzVisible')
    : zmanRowLabel(key, visible.find((z) => z.key === key)?.label ?? '', settings).label;

  return (
    <HomeCardShell
      color={color}
      caption={tomorrow ? t('zman.tomorrowSfx', { title }) : title}
      onPress={() => navigation.navigate('Zmanim')}
      onLongPress={onLongPress}
    >
      <View style={s.row}>
        <Text style={[homeCardText.big, s.label, { color: Colors.goldDeep }]}>{label}</Text>
        <Text style={homeCardText.time}>
          {minToStr(result[key] as number, isNetz || key === 'shkia')}
        </Text>
      </View>
    </HomeCardShell>
  );
}

const s = StyleSheet.create({
  row:   { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { flexShrink: 1 },
});
