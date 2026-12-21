import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { collection, getDocs, query, where, doc, deleteDoc, updateDoc } from 'firebase/firestore';
import { useNavigation } from '@react-navigation/native';
import { db } from '../../services/firebase';
import { AppAlert as Alert } from '../../components/AppAlert';
import { useCityId } from '../../hooks/useCityId';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';
import { ShabbatGoy } from '../../types';

const ACCENT = Colors.goldDeep;

/**
 * The city's list of Shabbat helpers: what residents suggested and is waiting,
 * and what is published. A manager adds one through the same form residents
 * use, and approves it here. Like the other admin screens, Hebrew only.
 */
export default function ManageShabbatGoyScreen() {
  const cityId = useCityId();
  const navigation = useNavigation<any>();
  const [items, setItems] = useState<ShabbatGoy[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!cityId) return;
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'shabbatGoys'), where('cityId', '==', cityId)));
      setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ShabbatGoy));
    } catch (err) {
      console.error('ManageShabbatGoyScreen load error:', err);
    } finally {
      setLoading(false);
    }
  }, [cityId]);

  useEffect(() => navigation.addListener('focus', load), [navigation, load]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity
          onPress={() => navigation.navigate('ShabbatGoySubmit')}
          style={{ marginRight: 4, padding: 6 }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button" accessibilityLabel="הוספה לרשימה"
        >
          <Ionicons name="add" size={26} color={Colors.white} />
        </TouchableOpacity>
      ),
    });
  }, [navigation]);

  const act = async (work: Promise<void>) => {
    await work.catch((e) => Alert.alert('שגיאה', e.message ?? 'פעולה נכשלה'));
    await load();
  };
  const setStatus = (g: ShabbatGoy, status: ShabbatGoy['status']) =>
    act(updateDoc(doc(db, 'shabbatGoys', g.id), { status }));

  function remove(g: ShabbatGoy) {
    Alert.alert('מחיקה מהרשימה', `למחוק את "${g.name}"?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחק', style: 'destructive', onPress: () => act(deleteDoc(doc(db, 'shabbatGoys', g.id))) },
    ]);
  }

  const pending = items.filter((g) => g.status === 'pending');
  const approved = items.filter((g) => g.status === 'approved').sort((a, b) => a.name.localeCompare(b.name, 'he'));

  const details = (g: ShabbatGoy) => (
    <View style={{ flex: 1 }}>
      <Text style={s.name}>{g.name}</Text>
      <Text style={s.meta}>{g.phone}{g.area ? ` · ${g.area}` : ''}</Text>
      {!!g.notes && <Text style={s.meta}>{g.notes}</Text>}
      {g.status === 'pending' && !!g.createdByName && <Text style={s.by}>הוגש ע"י: {g.createdByName}</Text>}
    </View>
  );

  return (
    <ScrollView style={s.container} contentContainerStyle={{ padding: Spacing.md, paddingBottom: 60 }}>
      {loading ? <ActivityIndicator color={ACCENT} style={{ marginTop: 20 }} /> : (
        <>
          <Text style={s.title}>ממתינים לאישור ({pending.length})</Text>
          {pending.length === 0 && <Text style={s.empty}>אין בקשות ממתינות</Text>}
          {pending.map((g) => (
            <View key={g.id} style={s.card}>
              {details(g)}
              <View style={s.actions}>
                <TouchableOpacity style={s.rejectBtn} onPress={() => setStatus(g, 'rejected')}>
                  <Text style={s.rejectTxt}>דחה</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.approveBtn} onPress={() => setStatus(g, 'approved')}>
                  <Text style={s.approveTxt}>אשר ופרסם</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}

          <Text style={[s.title, { marginTop: Spacing.lg }]}>מפורסמים ({approved.length})</Text>
          {approved.length === 0 && <Text style={s.empty}>הרשימה עדיין ריקה</Text>}
          {approved.map((g) => (
            <View key={g.id} style={[s.card, s.row]}>
              {details(g)}
              <TouchableOpacity onPress={() => remove(g)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button" accessibilityLabel="מחיקה">
                <Ionicons name="trash-outline" size={18} color={Colors.danger} />
              </TouchableOpacity>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  title: { fontSize: 14, fontWeight: '800', color: Colors.text, marginBottom: Spacing.sm },
  empty: { fontSize: 14, color: Colors.textMuted, marginBottom: Spacing.sm },
  card: {
    backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md,
    marginBottom: Spacing.sm, borderRightWidth: 4, borderRightColor: ACCENT, ...Shadow.card,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name: { fontSize: 14, fontWeight: '700', color: Colors.text },
  meta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  by: { fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  actions: {
    flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm,
    borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm,
  },
  rejectBtn: {
    borderWidth: 1.5, borderColor: Colors.danger, borderRadius: Radius.md, paddingVertical: 10, paddingHorizontal: 16,
  },
  rejectTxt: { fontSize: 14, fontWeight: '700', color: Colors.danger },
  approveBtn: { flex: 1, alignItems: 'center', backgroundColor: Colors.success, borderRadius: Radius.md, paddingVertical: 10 },
  approveTxt: { fontSize: 14, fontWeight: '700', color: Colors.white },
});
