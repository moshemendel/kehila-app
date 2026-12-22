import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ImageSourcePropType } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import CouncilServiceCard from '../../components/CouncilServiceCard';
import TileGrid, { Tile } from '../../components/TileGrid';
import MarriageScreen from './MarriageScreen';
import ReadingModal from '../../components/ReadingModal';
import TilePopup from '../../components/TilePopup';
import { Blocks } from '../../components/MarriageReadings';
import TEXTS from '../../data/lifecycle.json';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { Colors, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';
import AskRabbiLink from '../../components/AskRabbiLink';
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

// Drawn icons shared with other sections: scales over a book for halacha,
// the siddur for an order of service, a scroll for a study.
const HALACHOT_IMAGE = require('../../../assets/images/mourning/tziduk.png');
const ORDER_IMAGE = require('../../assets/icons/Siddur.png');
const STUDY_IMAGE = require('../../assets/icons/TorahClasses.png');

/** What there is to open on a topic, besides the council's own cards. */
function readingTiles(topic: LifeCycleTopic, onRead: (key: ReadingKey) => void, navigation: any): Tile[] {
  const texts = READINGS[topic] ?? {};
  const tiles: Tile[] = (['halachot', 'order'] as ReadingKey[])
    .filter((key) => !!texts[key])
    .map((key) => ({
      key,
      image: key === 'halachot' ? HALACHOT_IMAGE : ORDER_IMAGE,
      title: readingTitle(topic, key),
      onPress: () => onRead(key),
    }));
  // The night before the brit has a screen of its own, to share out the study.
  if (topic === 'brit') {
    tiles.push({
      key: 'yitzchak', image: STUDY_IMAGE,
      title: tr("ליל ברית יצחק"), onPress: () => navigation.navigate('BritYitzchak'),
    });
  }
  // So has the order of study for a new home, shared out among the guests.
  if (topic === 'house') {
    tiles.push({
      key: 'chanukat', image: STUDY_IMAGE,
      title: tr("סדר חנוכת הבית"), onPress: () => navigation.navigate('ChanukatHabayit'),
    });
  }
  return tiles;
}

function TopicReading({ topic, reading, onClose }: { topic: LifeCycleTopic; reading: ReadingKey; onClose: () => void }) {
  return (
    <ReadingModal
      accent={Colors.marriage} title={readingTitle(topic, reading)} onClose={onClose}
      autoScroll={reading !== 'halachot'}
    >
      <Blocks blocks={READINGS[topic]?.[reading] ?? []} />
      <AskRabbiLink color={Colors.marriage} onBeforeNavigate={onClose} />
      {reading === 'order' && <Text style={s.source}>מקור: סידור עדות המזרח, ספריא (CC0)</Text>}
    </ReadingModal>
  );
}

/**
 * The grid of occasions. An occasion with the council's own cards, or with
 * more than three things to open, has a screen of its own; one with two or
 * three opens them in a window over this grid, and one with a single reading
 * opens it straight away.
 */
export default function LifeCycleScreen() {
  useAnalyticsTrack('lifecycle');
  const navigation = useNavigation<any>();
  const { bottom } = useSafeAreaInsets();
  const cityId = useCityId();
  const { city, refetch } = useCity(cityId);
  useFocusEffect(useCallback(() => { refetch(); }, [refetch]));
  const [popup, setPopup] = useState<LifeCycleTopic | null>(null);
  const [reading, setReading] = useState<{ topic: LifeCycleTopic; key: ReadingKey } | null>(null);
  const info = topicInfo();

  const open = (topic: LifeCycleTopic) => {
    const inner = readingTiles(topic, (key) => setReading({ topic, key }), navigation);
    const hasServices = ofTopic(city?.lifecycleServices ?? [], topic).length > 0;
    if (topic === 'marriage' || hasServices || inner.length === 0 || inner.length > 3) {
      navigation.navigate('LifeCycleTopic', { topic });
    } else if (inner.length === 1) {
      inner[0].onPress();
    } else {
      setPopup(topic);
    }
  };

  const tiles: Tile[] = (Object.keys(info) as LifeCycleTopic[]).map((key) => ({
    key, image: info[key].image, title: info[key].title, onPress: () => open(key),
  }));

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.marriage} title={tr("מעגל החיים")} />
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 24 }}>
        <TileGrid tiles={tiles} color={Colors.marriage} />
      </ScrollView>
      {!!popup && (
        <TilePopup
          title={info[popup].title}
          color={Colors.marriage}
          tiles={readingTiles(popup, (key) => setReading({ topic: popup, key }), navigation)}
          onClose={() => setPopup(null)}
        />
      )}
      {!!reading && <TopicReading topic={reading.topic} reading={reading.key} onClose={() => setReading(null)} />}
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
  const tiles = readingTiles(topic, setReading, navigation);

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.marriage} title={topicInfo()[topic].title} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 24 }}>
        <TileGrid tiles={tiles} color={Colors.marriage} />
        <AskRabbiLink color={Colors.marriage} />
        <View style={{ height: Spacing.sm }} />
        {services.map((sv) => <CouncilServiceCard key={sv.id} item={sv} accent={Colors.marriage} />)}
        {services.length === 0 && tiles.length === 0 && (
          <Text style={s.emptyText}>{tr("המידע בנושא זה יתווסף בקרוב.")}</Text>
        )}
      </ScrollView>
      {!!reading && <TopicReading topic={topic} reading={reading} onClose={() => setReading(null)} />}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  source: { fontSize: 12, color: Colors.textMuted, writingDirection: 'rtl', textAlign: 'center', marginTop: 16 },
  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.lg },
});
