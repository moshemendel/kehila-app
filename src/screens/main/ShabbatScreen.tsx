import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import TileGrid, { Tile } from '../../components/TileGrid';
import { useAnalyticsTrack } from '../../services/analytics';
import { Colors, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/** What the city offers for Shabbat: the eruv, and who can help on the day. */
export const shabbatTiles = (navigation: any): Tile[] => [
  { key: 'eruv', image: require('../../../assets/images/shabbat/eruv.png'), title: tr("עירוב"), onPress: () => navigation.navigate('EruvMap') },
  { key: 'goy', image: require('../../../assets/images/shabbat/goy.png'), title: tr("גוי של שבת"), onPress: () => navigation.navigate('ShabbatGoy') },
];

/**
 * The home shortcut opens these in a window (TilePopup); this screen is
 * where any other way in to the Shabbat section lands.
 */
export default function ShabbatScreen() {
  useAnalyticsTrack('shabbat');
  const navigation = useNavigation<any>();
  const { bottom } = useSafeAreaInsets();
  const tiles = shabbatTiles(navigation);

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.goldDeep} title={tr("שבת")} />
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 24 }}>
        <TileGrid tiles={tiles} color={Colors.goldDeep} />
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
});
