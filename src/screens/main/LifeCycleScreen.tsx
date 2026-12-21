import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ImageSourcePropType } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import CouncilServiceCard from '../../components/CouncilServiceCard';
import TileGrid, { Tile } from '../../components/TileGrid';
import MarriageScreen from './MarriageScreen';
import ReadingModal from '../../components/ReadingModal';
import { Blocks } from '../../components/MarriageReadings';
import TEXTS from '../../data/lifecycle.json';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { Colors, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';
import { MourningService } from '../../types';

/** The occasions of a Jewish life, in the order they come. */
export type LifeCycleTopic =
  | 'brit' | 'pidyon' | 'zeved' | 'barmitzvah' | 'marriage' | 'house' | 'torah';

interface TopicInfo { image: ImageSourcePropType; title: string }

function topicInfo(): Record<LifeCycleTopic, TopicInfo> {
  return {
    brit:       { image: require('../../../assets/images/lifecycle/brit.png'),       title: tr("ברית מילה") },
    pidyon:     { image: require('../../../assets/images/lifecycle/pidyon.png'),     title: tr("פדיון הבן") },
    zeved:      { image: require('../../../assets/images/lifecycle/zeved.png'),      title: tr("זבד הבת") },
    barmitzvah: { image: require('../../../assets/images/lifecycle/barmitzvah.png'), title: tr("בר מצווה") },
    marriage:   { image: require('../../assets/icons/Marriage.png'),                 title: tr("נישואין") },
    house:      { image: require('../../../assets/images/lifecycle/house.png'),      title: tr("חנוכת בית") },
    torah:      { image: require('../../../assets/images/lifecycle/torah.png'),      title: tr("הכנסת ספר תורה") },
  };
}

/**
 * A topic's cards are the records of `lifecycleServices` whose id starts with
 * the topic's key and a dash ("brit-mohalim"), the way a bride instructor's
 * starts with "marriage-bride". Marriage keeps its own field and screen.
 */
/**
 * What there is to read on a topic: the main halachot, written for the app as
 * a general summary, and where there is one the order of the ceremony as
 * published in Sefaria's Siddur Edot HaMizrach (CC0). Hebrew in every language,
 * like the rest of the liturgy.
 */
type ReadingKey = 'halachot' | 'order';
type TopicTexts = Partial<Record<ReadingKey, string[][]>>;
const READINGS = TEXTS as Record<string, TopicTexts>;

const ORDER_TITLE: Partial<Record<LifeCycleTopic, string>> = {
  brit: 'סדר ברית מילה',
  pidyon: 'סדר פדיון הבן',
  zeved: 'סדר זבד הבת',
};
const readingTitle = (topic: LifeCycleTopic, key: ReadingKey) =>
  key === 'halachot' ? tr("עיקרי ההלכות") : tr(ORDER_TITLE[topic] ?? '');

const ofTopic = (services: MourningService[], topic: LifeCycleTopic) =>
  services.filter((sv) => sv.id.startsWith(`${topic}-`));

/** The grid of occasions; each leads to its own screen. */
export default function LifeCycleScreen() {
  useAnalyticsTrack('lifecycle');
  const navigation = useNavigation<any>();
  const { bottom } = useSafeAreaInsets();
  const info = topicInfo();

  const tiles: Tile[] = (Object.keys(info) as LifeCycleTopic[]).map((key) => ({
    key, image: info[key].image, title: info[key].title,
    onPress: () => navigation.navigate('LifeCycleTopic', { topic: key }),
  }));

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.marriage} title={tr("מעגל החיים")} />
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 24 }}>
        <TileGrid tiles={tiles} color={Colors.marriage} />
      </ScrollView>
    </View>
  );
}

/** One occasion: what the council has to say about it and who to turn to. */
export function LifeCycleTopicScreen() {
  const { topic } = useRoute().params as { topic: LifeCycleTopic };
  if (topic === 'marriage') return <MarriageScreen />;
  return <TopicCards topic={topic} />;
}

function TopicCards({ topic }: { topic: LifeCycleTopic }) {
  const navigation = useNavigation<any>();
  const cityId = useCityId();
  const { city, refetch } = useCity(cityId);
  const { bottom } = useSafeAreaInsets();
  // The city record is cached: pick up a manager's changes on each visit.
  useFocusEffect(useCallback(() => { refetch(); }, [refetch]));
  const services = ofTopic(city?.lifecycleServices ?? [], topic);
  const [reading, setReading] = useState<ReadingKey | null>(null);
  const texts = READINGS[topic] ?? {};

  const tiles: Tile[] = (['halachot', 'order'] as ReadingKey[])
    .filter((key) => !!texts[key])
    .map((key) => ({
      key,
      icon: (key === 'halachot' ? 'list-outline' : 'reader-outline') as Tile['icon'],
      title: readingTitle(topic, key),
      onPress: () => setReading(key),
    }));
  // The night before the brit has a screen of its own, to share out the study.
  if (topic === 'brit') {
    tiles.push({
      key: 'yitzchak', icon: 'people-outline',
      title: tr("ליל ברית יצחק"), onPress: () => navigation.navigate('BritYitzchak'),
    });
  }

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.marriage} title={topicInfo()[topic].title} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 24 }}>
        <TileGrid tiles={tiles} color={Colors.marriage} />
        <View style={{ height: Spacing.md }} />
        {services.map((sv) => <CouncilServiceCard key={sv.id} item={sv} accent={Colors.marriage} />)}
        {services.length === 0 && tiles.length === 0 && (
          <Text style={s.emptyText}>{tr("המידע בנושא זה יתווסף בקרוב.")}</Text>
        )}
      </ScrollView>
      {!!reading && (
        <ReadingModal accent={Colors.marriage} title={readingTitle(topic, reading)} onClose={() => setReading(null)}>
          <Blocks blocks={texts[reading] ?? []} />
          {reading === 'order' && <Text style={s.source}>מקור: סידור עדות המזרח, ספריא (CC0)</Text>}
        </ReadingModal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  source: { fontSize: 12, color: Colors.textMuted, writingDirection: 'rtl', textAlign: 'center', marginTop: 16 },
  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.lg },
});
