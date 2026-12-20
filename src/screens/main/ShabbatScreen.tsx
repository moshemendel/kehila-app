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
export default function ShabbatScreen() {
  useAnalyticsTrack('shabbat');
  const navigation = useNavigation<any>();
  const { bottom } = useSafeAreaInsets();

  const tiles: Tile[] = [
    { key: 'eruv', icon: 'shield-outline', title: tr("עירוב"), onPress: () => navigation.navigate('EruvMap') },
    { key: 'goy', icon: 'hand-left-outline', title: tr("גוי של שבת"), onPress: () => navigation.navigate('ShabbatGoy') },
  ];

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
