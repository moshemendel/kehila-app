import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import CouncilServiceCard from '../../components/CouncilServiceCard';
import MarriageReadings from '../../components/MarriageReadings';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { Colors, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/** Registering for marriage and getting ready for the wedding. */
export default function MarriageScreen() {
  useAnalyticsTrack('marriage');
  const cityId = useCityId();
  const { city, loading, refetch } = useCity(cityId);
  const { bottom } = useSafeAreaInsets();
  const [refreshing, setRefreshing] = useState(false);
  const services = city?.marriageServices ?? [];

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);
  // The city record is cached: pick up a manager's changes on each visit.
  useFocusEffect(useCallback(() => { refetch(); }, [refetch]));

  return (
    <View style={s.container}>
      <ScreenHeader color={Colors.marriage} title={tr("נישואין")} />
      {loading && !city ? (
        <ActivityIndicator color={Colors.marriage} style={{ marginTop: 60 }} size="large" />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: Spacing.md, paddingBottom: bottom + 48 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[Colors.marriage]} />}
        >
          {services.map((sv) => (
            <CouncilServiceCard key={sv.id} item={sv} accent={Colors.marriage} />
          ))}
          <MarriageReadings />
          {services.length === 0 && (
            <Text style={s.emptyText}>{tr("אין עדיין פרטים על רישום נישואין בעיר הזו.")}</Text>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.md },
});
