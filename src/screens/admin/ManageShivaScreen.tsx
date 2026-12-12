import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import ShivaCard from '../../components/ShivaCard';
import { AppAlert as Alert } from '../../components/AppAlert';
import { approveShivaHouse, removeShivaHouse, subscribeShivaHouses } from '../../services/shiva';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { ShivaHouse } from '../../types';
import { tr } from '../../i18n/tr';

/** Mourning notices: approve what residents sent, remove what is published. */
export default function ManageShivaScreen() {
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const [pending, setPending] = useState<ShivaHouse[]>([]);
  const [approved, setApproved] = useState<ShivaHouse[]>([]);

  useEffect(() => {
    if (!cityId) return;
    const a = subscribeShivaHouses(cityId, 'pending', setPending);
    const b = subscribeShivaHouses(cityId, 'approved', setApproved);
    return () => { a(); b(); };
  }, [cityId]);

  const failed = () => Alert.alert(tr("שגיאה"), tr("הפעולה נכשלה. נסו שוב."));

  function remove(house: ShivaHouse) {
    Alert.alert(tr("מחיקת מודעה"), tr("למחוק את מודעת משפחת {{name}}?", { name: house.familyName }), [
      { text: tr("ביטול"), style: 'cancel' },
      { text: tr("מחיקה"), style: 'destructive', onPress: () => removeShivaHouse(house.id).catch(failed) },
    ]);
  }

  const list = (houses: ShivaHouse[], isPending: boolean) => houses.map((h) => (
    <ShivaCard key={h.id} house={h} cityName={city?.name}>
      <View style={s.actions}>
        {isPending && (
          <TouchableOpacity style={s.approve} onPress={() => approveShivaHouse(h.id).catch(failed)}>
            <Text style={s.approveTxt}>{tr("אישור ופרסום")}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={s.remove} onPress={() => remove(h)}>
          <Text style={s.removeTxt}>{isPending ? tr("דחייה") : tr("הסרה")}</Text>
        </TouchableOpacity>
      </View>
    </ShivaCard>
  ));

  return (
    <ScrollView contentContainerStyle={s.body}>
      <Text style={s.title}>{tr("ממתינות לאישור")}</Text>
      {pending.length === 0 ? <Text style={s.empty}>{tr("אין מודעות ממתינות")}</Text> : list(pending, true)}
      <Text style={s.title}>{tr("מפורסמות")}</Text>
      {approved.length === 0 ? <Text style={s.empty}>{tr("אין מודעות מפורסמות")}</Text> : list(approved, false)}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  body: { padding: Spacing.md },
  title: { fontSize: 16, fontWeight: '800', color: Colors.text, marginVertical: Spacing.sm },
  empty: { fontSize: 13, color: Colors.textMuted },
  actions: { flexDirection: 'row', gap: 8, marginTop: Spacing.sm },
  approve: { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 8 },
  approveTxt: { color: Colors.white, fontWeight: '700', fontSize: 13 },
  remove: { borderWidth: 1, borderColor: Colors.danger, borderRadius: Radius.md, paddingHorizontal: 16, paddingVertical: 8 },
  removeTxt: { color: Colors.danger, fontWeight: '700', fontSize: 13 },
});
