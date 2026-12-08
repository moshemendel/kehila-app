import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, RefreshControl, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import CouncilServiceCard from '../../components/CouncilServiceCard';
import MarriageReadings from '../../components/MarriageReadings';
import { useAnalyticsTrack } from '../../services/analytics';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { Colors, Spacing, CardShell } from '../../utils/theme';
import { tr } from '../../i18n/tr';
import { MourningService } from '../../types';

/** Bride instructors are the records whose id starts so; the rest is registration. */
const isBrideGuide = (sv: MourningService) => sv.id.startsWith('marriage-bride');

/** A button that shows its cards underneath; nothing at all when it has none. */
function Group({ icon, title, items }: {
  icon: keyof typeof Ionicons.glyphMap; title: string; items: MourningService[];
}) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <>
      <TouchableOpacity
        style={s.group}
        onPress={() => setOpen((v) => !v)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Ionicons name={icon} size={20} color={Colors.marriage} />
        <Text style={s.groupTitle}>{title}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textMuted} />
      </TouchableOpacity>
      {open && items.map((sv) => <CouncilServiceCard key={sv.id} item={sv} accent={Colors.marriage} />)}
    </>
  );
}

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
          <Group icon="document-text-outline" title={tr("רישום נישואין")} items={services.filter((sv) => !isBrideGuide(sv))} />
          <Group icon="people-outline" title={tr("הדרכת כלות")} items={services.filter(isBrideGuide)} />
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
  group: { ...CardShell, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  groupTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: Colors.text },
  emptyText: { fontSize: 14, color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.md },
});
