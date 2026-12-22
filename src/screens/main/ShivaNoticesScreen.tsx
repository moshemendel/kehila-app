import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import ShivaCard from '../../components/ShivaCard';
import ShivaFormSheet from '../../components/ShivaFormSheet';
import NoticeCreator from '../../components/NoticeCreator';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { useAuth } from '../../context/AuthContext';
import { useShivaHouses } from '../../hooks/useShivaHouses';
import { Colors, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';

const ACCENT = Colors.cemetery;

/**
 * Who is sitting shiva now, and publishing a notice. Its own screen so that
 * however many families there are, the mourning screen's grid stays in reach.
 */
export default function ShivaNoticesScreen() {
  useAnalyticsTrack('shiva_notices');
  const { bottom } = useSafeAreaInsets();
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const { appUser, isGuest } = useAuth();
  const shivaHouses = useShivaHouses(cityId);
  const [shivaForm, setShivaForm] = useState(false);
  const canPublish = !!appUser && !isGuest;

  return (
    <View style={s.container}>
      <ScreenHeader color={ACCENT} title={tr("מודעות אבל")} subtitle={tr("יושבים שבעה")} />
      <ScrollView contentContainerStyle={[s.list, { paddingBottom: bottom + 24 }]} showsVerticalScrollIndicator={false}>
        {canPublish && (
          <NoticeCreator cityId={cityId} userId={appUser.uid} color={ACCENT} onManual={() => setShivaForm(true)} />
        )}
        <View style={{ height: Spacing.md }} />
        {shivaHouses.length === 0
          ? <Text style={s.emptyText}>{tr("אין כרגע מודעות אבל")}</Text>
          : shivaHouses.map((h) => <ShivaCard key={h.id} house={h} cityName={city?.name} />)}
      </ScrollView>
      {canPublish && (
        <ShivaFormSheet visible={shivaForm} onClose={() => setShivaForm(false)} cityId={cityId} userId={appUser.uid} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  list: { padding: Spacing.md },
  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', paddingVertical: 12 },
});
