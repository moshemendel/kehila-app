import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import CouncilServiceCard from '../../components/CouncilServiceCard';
import MarriageReadings, { Reading, readingTitle } from '../../components/MarriageReadings';
import TileGrid, { Tile } from '../../components/TileGrid';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { Colors, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';
import AskRabbiLink from '../../components/AskRabbiLink';
import { MourningService } from '../../types';

/** Bride instructors are the records whose id starts so; the rest is registration. */
const isBrideGuide = (sv: MourningService) => sv.id.startsWith('marriage-bride');

type Section = 'registration' | 'guides';

const sectionTitle = (section: Section) =>
  section === 'registration' ? tr("רישום נישואין") : tr("הדרכת כלות");

const inSection = (services: MourningService[], section: Section) =>
  services.filter((sv) => isBrideGuide(sv) === (section === 'guides'));

/** Registering for marriage and getting ready for the wedding. */
export default function MarriageScreen() {
  useAnalyticsTrack('marriage');
  const navigation = useNavigation<any>();
  const cityId = useCityId();
  const { city, loading, refetch } = useCity(cityId);
  const { bottom } = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const [reading, setReading] = useState<Reading | null>(null);
  const services = city?.marriageServices ?? [];

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);
  // The city record is cached: pick up a manager's changes on each visit.
  useFocusEffect(useCallback(() => { refetch(); }, [refetch]));

  const tiles: Tile[] = [
    ...(['registration', 'guides'] as Section[])
      .filter((key) => inSection(services, key).length > 0)
      .map((key) => ({
        key,
        image: key === 'registration'
          ? require('../../../assets/images/marriage/registration.png')
          : require('../../../assets/images/marriage/guides.png'),
        title: sectionTitle(key),
        onPress: () => navigation.navigate('MarriageSection', { section: key }),
      })),
    { key: 'order', image: require('../../../assets/images/marriage/order.png'), title: readingTitle('order'), onPress: () => setReading('order') },
    { key: 'ketubah', image: require('../../../assets/images/marriage/ketubah.png'), title: readingTitle('ketubah'), onPress: () => setReading('ketubah') },
  ];

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.marriage} title={tr("נישואין")} onBack={() => navigation.goBack()} />
      {loading && !city ? (
        <ActivityIndicator color={Colors.marriage} style={{ marginTop: 60 }} size="large" />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 48 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[Colors.marriage]} />}
        >
          <TileGrid tiles={tiles} color={Colors.marriage} />
          <AskRabbiLink color={Colors.marriage} />
          {services.length === 0 && (
            <Text style={s.emptyText}>{tr("אין עדיין פרטים על רישום נישואין בעיר הזו.")}</Text>
          )}
          <MarriageReadings open={reading} onClose={() => setReading(null)} />
        </ScrollView>
      )}
    </View>
  );
}

/** The council's cards behind one button. */
export function MarriageSectionScreen() {
  const { section } = useRoute().params as { section: Section };
  const navigation = useNavigation();
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const { bottom } = useSafeAreaInsets();

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.marriage} title={sectionTitle(section)} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 24 }}>
        {inSection(city?.marriageServices ?? [], section).map((sv) => (
          <CouncilServiceCard key={sv.id} item={sv} accent={Colors.marriage} />
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.md },
});
