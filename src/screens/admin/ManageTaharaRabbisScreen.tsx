import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView,
  ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { AppAlert as Alert } from '../../components/AppAlert';
import SelectSheet from '../../components/SelectSheet';
import MapPickerModal from '../../components/MapPickerModal';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { getCity, updateTaharaRabbis } from '../../services/cities';
import { getSynagoguesByCity } from '../../services/synagogues';
import { managesContent } from '../../utils/roles';
import { Synagogue, TaharaRabbi } from '../../types';
import { Colors, Spacing, Radius, Shadow } from '../../utils/theme';

type TextKey = 'name' | 'phone' | 'role' | 'synagogue' | 'address' | 'neighborhood' | 'hours';

const FIELDS: { key: TextKey; label: string; placeholder?: string }[] = [
  { key: 'name',         label: 'שם *', placeholder: 'הרב ...' },
  { key: 'phone',        label: 'טלפון' },
  { key: 'role',         label: 'תפקיד', placeholder: 'רב העיר, רב קהילה...' },
  { key: 'synagogue',    label: 'בית כנסת' },
  { key: 'neighborhood', label: 'שכונה' },
  { key: 'address',      label: 'כתובת' },
];
/** The halacha list also says when each rabbi takes questions. */
const HALACHA_FIELDS = [...FIELDS, { key: 'hours' as const, label: 'זמינות', placeholder: 'למשל: א׳–ה׳ 20:00–21:00' }];

const newId = () => Math.random().toString(36).slice(2, 10);

/** The city's list of rabbis who check stains (City.taharaRabbis), or with
 *  route param list='halacha', those who answer questions (City.halachaRabbis). */
export default function ManageTaharaRabbisScreen() {
  const halacha = (useRoute().params as { list?: string } | undefined)?.list === 'halacha';
  const field = halacha ? 'halachaRabbis' as const : 'taharaRabbis' as const;
  const fields = halacha ? HALACHA_FIELDS : FIELDS;
  const cityId = useCityId();
  const navigation = useNavigation<any>();
  const { appUser } = useAuth();
  const { city, refetch } = useCity(cityId);
  const roles = appUser?.roles ?? (appUser?.role ? [appUser.role] : []);
  const allowed = managesContent(appUser) || roles.includes(halacha ? 'rabbis_manager' : 'mikveh_manager');

  const [items, setItems] = useState<TaharaRabbi[] | null>(null);
  const [synagogues, setSynagogues] = useState<Synagogue[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [picking, setPicking] = useState<'synagogue' | 'map' | null>(null);
  const [saving, setSaving] = useState(false);
  const dirty = useRef(false);

  useEffect(() => {
    // Read fresh, not from the cache: saving replaces the whole list.
    getCity(cityId)
      .then((c) => setItems(c?.[field] ?? []))
      .catch((e) => Alert.alert('שגיאה', e.message ?? 'לא ניתן לטעון את הרשימה'));
    getSynagoguesByCity(cityId)
      .then((list) => setSynagogues(list.sort((a, b) => a.name.localeCompare(b.name, 'he'))))
      .catch(() => {});
  }, [cityId]);

  useEffect(() => navigation.addListener('beforeRemove', (e: any) => {
    if (!dirty.current) return;
    e.preventDefault();
    Alert.alert('שינויים שלא נשמרו', 'לצאת בלי לשמור?', [
      { text: 'להישאר', style: 'cancel' },
      { text: 'לצאת', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
    ]);
  }), [navigation]);

  function change(next: TaharaRabbi[]) {
    dirty.current = true;
    setItems(next);
  }
  const patch = (id: string, p: Partial<TaharaRabbi>) =>
    change((items ?? []).map((r) => (r.id === id ? { ...r, ...p } : r)));

  function move(i: number, d: -1 | 1) {
    const next = [...(items ?? [])];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    change(next);
  }

  function add() {
    const id = newId();
    change([...(items ?? []), { id, name: '' }]);
    setOpenId(id);
  }

  function remove(r: TaharaRabbi) {
    Alert.alert('הסרה מהרשימה', `להסיר את "${r.name || 'ללא שם'}"?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'הסר', style: 'destructive', onPress: () => change((items ?? []).filter((x) => x.id !== r.id)) },
    ]);
  }

  async function save() {
    if (!items) return;
    const nameless = items.find((r) => !r.name.trim());
    if (nameless) { setOpenId(nameless.id); Alert.alert('חסר שם', 'לכל רב נדרש שם'); return; }
    setSaving(true);
    try {
      await updateTaharaRabbis(cityId, items, field);
      dirty.current = false;
      await refetch();
      navigation.goBack();
    } catch (e: any) {
      Alert.alert('שגיאה', e.message ?? 'לא ניתן לשמור');
    } finally {
      setSaving(false);
    }
  }

  if (!allowed) return <Text style={s.empty}>אין לך הרשאה לערוך את הרשימה</Text>;
  if (!items) return <ActivityIndicator color={Colors.mikveh} style={{ marginTop: 60 }} size="large" />;

  const open = items.find((r) => r.id === openId);

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: Spacing.md, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
        {items.length === 0 && <Text style={s.empty}>אין רבנים ברשימה, והכפתור לא מוצג לתושבים.</Text>}
        {items.map((r, i) => (
          <View key={r.id} style={s.card}>
            <TouchableOpacity style={s.head} onPress={() => setOpenId(openId === r.id ? null : r.id)}>
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{r.name || 'רב חדש'}</Text>
                <Text style={s.sub}>{[r.synagogue || r.role || r.neighborhood, r.phone].filter(Boolean).join(' · ')}</Text>
              </View>
              {r.latitude != null && <Ionicons name="location" size={14} color={Colors.success} />}
              <Ionicons name={openId === r.id ? 'chevron-up' : 'chevron-down'} size={18} color={Colors.textMuted} />
            </TouchableOpacity>

            {openId === r.id && (
              <View>
                {synagogues.length > 0 && (
                  <TouchableOpacity style={s.linkBtn} onPress={() => setPicking('synagogue')}>
                    <Ionicons name="business-outline" size={18} color={Colors.mikveh} />
                    <Text style={s.linkTxt}>בחירה מבתי הכנסת (ממלא כתובת ומיקום)</Text>
                  </TouchableOpacity>
                )}
                {fields.map((f) => (
                  <View key={f.key} style={s.fieldRow}>
                    <Text style={s.fieldLabel}>{f.label}</Text>
                    <TextInput
                      scrollEnabled={false}
                      style={s.fieldInput}
                      value={r[f.key] ?? ''}
                      onChangeText={(v) => patch(r.id, { [f.key]: v })}
                      placeholder={f.placeholder}
                      placeholderTextColor={Colors.textMuted}
                      keyboardType={f.key === 'phone' ? 'phone-pad' : 'default'}
                      textAlign="right"
                    />
                  </View>
                ))}
                <TouchableOpacity style={s.linkBtn} onPress={() => setPicking('map')}>
                  <Ionicons name="map-outline" size={18} color={Colors.mikveh} />
                  <Text style={s.linkTxt}>{r.latitude != null ? 'שינוי המיקום במפה' : 'סימון מיקום במפה'}</Text>
                </TouchableOpacity>
                {r.latitude != null && (
                  <TouchableOpacity style={s.linkBtn} onPress={() => patch(r.id, { latitude: undefined, longitude: undefined })}>
                    <Ionicons name="close-circle-outline" size={18} color={Colors.textSecondary} />
                    <Text style={[s.linkTxt, { color: Colors.textSecondary }]}>הסרת המיקום</Text>
                  </TouchableOpacity>
                )}
                <View style={s.tools}>
                  <TouchableOpacity onPress={() => move(i, -1)} disabled={i === 0} hitSlop={8} accessibilityLabel="למעלה">
                    <Ionicons name="arrow-up" size={20} color={i === 0 ? Colors.border : Colors.textSecondary} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => move(i, 1)} disabled={i === items.length - 1} hitSlop={8} accessibilityLabel="למטה">
                    <Ionicons name="arrow-down" size={20} color={i === items.length - 1 ? Colors.border : Colors.textSecondary} />
                  </TouchableOpacity>
                  <View style={{ flex: 1 }} />
                  <TouchableOpacity onPress={() => remove(r)} hitSlop={8} accessibilityLabel="הסר">
                    <Ionicons name="trash-outline" size={20} color={Colors.danger} />
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        ))}

        <TouchableOpacity style={s.addBtn} onPress={add}>
          <Ionicons name="add-circle-outline" size={20} color={Colors.mikveh} />
          <Text style={s.linkTxt}>הוספת רב</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.saveBtn} onPress={save} disabled={saving}>
          {saving ? <ActivityIndicator color={Colors.white} /> : <Text style={s.saveTxt}>שמור</Text>}
        </TouchableOpacity>
      </ScrollView>

      <SelectSheet
        visible={picking === 'synagogue' && !!open}
        title="בית כנסת"
        options={synagogues.map((x) => x.id)}
        labelFor={(id) => synagogues.find((x) => x.id === id)?.name ?? ''}
        subtitleFor={(id) => synagogues.find((x) => x.id === id)?.address?.he}
        selected={[]}
        accentColor={Colors.mikveh}
        onSelect={(id) => {
          const syn = synagogues.find((x) => x.id === id);
          if (!syn || !open) return;
          patch(open.id, {
            synagogue: syn.name,
            address: syn.address?.he ?? '',
            neighborhood: syn.neighborhood ?? '',
            latitude: syn.latitude,
            longitude: syn.longitude,
          });
        }}
        onClose={() => setPicking(null)}
      />
      <MapPickerModal
        visible={picking === 'map' && !!open}
        initialLat={open?.latitude}
        initialLon={open?.longitude}
        address={open?.address}
        cityName={city?.name}
        cityLat={city?.latitude}
        cityLon={city?.longitude}
        onConfirm={(latitude, longitude) => { if (open) patch(open.id, { latitude, longitude }); setPicking(null); }}
        onClose={() => setPicking(null)}
      />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  empty:     { textAlign: 'center', color: Colors.textSecondary, padding: Spacing.lg },
  card:      { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm, ...Shadow.card },
  head:      { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name:      { fontSize: 16, fontWeight: '700', color: Colors.text },
  sub:       { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  linkBtn:   { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 12 },
  linkTxt:   { fontSize: 14, fontWeight: '600', color: Colors.mikveh },
  fieldRow:  { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  fieldLabel:{ fontSize: 12, color: Colors.textMuted, width: 80 },
  fieldInput:{ flex: 1, fontSize: 15, color: Colors.text },
  tools:     { flexDirection: 'row', alignItems: 'center', gap: 20, paddingTop: 14 },
  addBtn:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12 },
  saveBtn:   { backgroundColor: Colors.mikveh, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center' },
  saveTxt:   { fontSize: 16, fontWeight: '700', color: Colors.white },
});
