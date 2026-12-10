import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  TouchableOpacity, TextInput, ActivityIndicator,
} from 'react-native';
import { AppAlert as Alert } from '../../components/AppAlert';

import { useNavigation } from '@react-navigation/native';
import ScreenHeader from '../../components/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { collection, addDoc, serverTimestamp, doc, getDoc } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { GemachCategory } from '../../types';
import type { City } from '../../types';
import TimeRangePicker from '../../components/TimeRangePicker';
import NeighborhoodPickerModal from '../../components/NeighborhoodPickerModal';
import { tr } from '../../i18n/tr';

const GEMACH_COLOR = Colors.gemachDeep;

const CATEGORIES: { key: GemachCategory; label: string }[] = [
  { key: 'clothing',  get label() { return tr("ביגוד"); } },
  { key: 'baby',      get label() { return tr("תינוקות"); } },
  { key: 'medical',   get label() { return tr("ציוד רפואי"); } },
  { key: 'food',      get label() { return tr("מזון"); } },
  { key: 'books',     get label() { return tr("ספרים"); } },
  { key: 'wedding',   get label() { return tr("חתנות"); } },
  { key: 'household', get label() { return tr("ציוד בית"); } },
  { key: 'tools',     get label() { return tr("כלים"); } },
  { key: 'other',     get label() { return tr("אחר"); } },
];

export default function GemachSubmitScreen() {
  const navigation = useNavigation();
  const { top, bottom } = useSafeAreaInsets();
  const { appUser, firebaseUser } = useAuth();
  const cityId = useCityId();

  const [name,        setName]        = useState('');
  const [category,    setCategory]    = useState<GemachCategory>('clothing');
  const [contactName, setContactName] = useState('');
  const [phone,       setPhone]       = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [description, setDescription] = useState('');
  const [hours,       setHours]       = useState('');
  const [saving,      setSaving]      = useState(false);
  const [neighborhoods, setNeighborhoods] = useState<string[]>([]);
  const [neighborhoodPickerOpen, setNeighborhoodPickerOpen] = useState(false);

  useEffect(() => {
    if (!cityId) return;
    getDoc(doc(db, 'cities', cityId)).then(snap => {
      const d = snap.data() as City | undefined;
      setNeighborhoods(d?.neighborhoods ?? []);
    });
  }, [cityId]);

  async function handleSubmit() {
    if (!cityId)             { Alert.alert(tr("שגיאה"), tr("לא נמצאה עיר — נסה לבחור עיר בפרופיל")); return; }
    if (!name.trim())        { Alert.alert(tr("שגיאה"), tr("יש להזין שם גמ\"ח")); return; }
    if (!contactName.trim()) { Alert.alert(tr("שגיאה"), tr("יש להזין שם איש קשר")); return; }
    if (!phone.trim())       { Alert.alert(tr("שגיאה"), tr("יש להזין מספר טלפון")); return; }

    setSaving(true);
    try {
      await addDoc(collection(db, 'pending_gemachs'), {
        cityId,
        name:        name.trim(),
        category,
        contactName: contactName.trim(),
        phone:       phone.trim(),
        neighborhood: neighborhood.trim() || null,
        description: description.trim() || null,
        hours:       hours.trim() || null,
        submittedBy:     appUser?.uid ?? firebaseUser?.uid ?? null,
        submittedByName: appUser?.displayName ?? null,
        submittedAt: serverTimestamp(),
        status: 'pending',
      });
      Alert.alert(
        tr("תודה!"),
        tr("הגמ\"ח נשלח לאישור. לאחר בדיקה הוא יופיע ברשימה."),
        [{ text: tr("סגור"), onPress: () => navigation.goBack() }],
      );
    } catch (err: any) {
      const msg = err?.code === 'permission-denied'
        ? tr("אין הרשאה לשלוח — ודא שהינך מחובר")
        : tr("לא ניתן לשלוח. נסה שנית.");
      Alert.alert(tr("שגיאה"), msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={s.root}>
      <ScreenHeader
        color={Colors.gemachDeep}
        title={tr("הוספת גמ\"ח")}
        subtitle={tr("הבקשה תשלח לאישור מנהל")}
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={[s.form, { paddingBottom: bottom + 40 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Category picker */}
        <Text style={s.label}>{tr("קטגוריה")}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.categoryChips}>
          {CATEGORIES.map(cat => (
            <TouchableOpacity
              key={cat.key}
              style={[s.catChip, category === cat.key && s.catChipActive]}
              onPress={() => setCategory(cat.key)}
            >
              <Text style={[s.catChipTxt, category === cat.key && s.catChipTxtActive]}>
                {cat.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={s.label}>{tr("שם הגמ\"ח")}{' '}<Text style={s.required}>*</Text></Text>
        <TextInput scrollEnabled={false}
          style={s.input}
          value={name}
          onChangeText={setName}
          placeholder={tr("לדוגמה: גמ\"ח בגדי ילדים")}
          placeholderTextColor={Colors.textMuted}
          textAlign="right"
        />

        <Text style={s.label}>{tr("שם איש קשר")}{' '}<Text style={s.required}>*</Text></Text>
        <TextInput scrollEnabled={false}
          style={s.input}
          value={contactName}
          onChangeText={setContactName}
          placeholder={tr("שם מלא")}
          placeholderTextColor={Colors.textMuted}
          textAlign="right"
        />

        <Text style={s.label}>{tr("טלפון")}{' '}<Text style={s.required}>*</Text></Text>
        <TextInput scrollEnabled={false}
          style={s.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="050-0000000"
          placeholderTextColor={Colors.textMuted}
          keyboardType="phone-pad"
          textAlign="right"
        />

        {neighborhoods.length > 0 && (
          <>
            <Text style={s.label}>{tr("שכונה")}</Text>
            <TouchableOpacity style={s.dropdownField} onPress={() => setNeighborhoodPickerOpen(true)} activeOpacity={0.7}>
              <Text style={neighborhood ? s.dropdownValue : s.dropdownPlaceholder}>
                {neighborhood || tr("לא רלוונטי")}
              </Text>
              <Ionicons name="chevron-down" size={18} color={Colors.textMuted} />
            </TouchableOpacity>

            <NeighborhoodPickerModal
              visible={neighborhoodPickerOpen}
              options={neighborhoods}
              selected={neighborhood || undefined}
              canAdd={false}
              onSelect={(n) => setNeighborhood(n ?? '')}
              onAddNew={async () => false}
              onClose={() => setNeighborhoodPickerOpen(false)}
            />
          </>
        )}

        <Text style={s.label}>{tr("שעות פעילות")}</Text>
        <TimeRangePicker value={hours} onChange={setHours} />

        <Text style={s.label}>{tr("תיאור")}</Text>
        <TextInput scrollEnabled={false}
          style={[s.input, s.textarea]}
          value={description}
          onChangeText={setDescription}
          placeholder={tr("פרטים נוספים על הגמ\"ח...")}
          placeholderTextColor={Colors.textMuted}
          multiline
          numberOfLines={3}
          textAlign="right"
          textAlignVertical="top"
        />

        <TouchableOpacity
          style={[s.submitBtn, saving && s.submitBtnDisabled]}
          onPress={handleSubmit}
          disabled={saving}
          activeOpacity={0.8}
        >
          {saving
            ? <ActivityIndicator color={Colors.white} />
            : <Text style={s.submitTxt}>{tr("שלח לאישור")}</Text>}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },


  form:  { padding: Spacing.md, gap: 4 },
  label: { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, marginTop: 14, marginBottom: 6 },
  required: { color: Colors.danger },

  input: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.md, paddingVertical: 12,
    fontSize: 15, color: Colors.text,
  },
  textarea: { height: 90, paddingTop: 12 },
  dropdownField: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.md, paddingVertical: 12,
  },
  dropdownValue: { fontSize: 15, color: Colors.text },
  dropdownPlaceholder: { fontSize: 15, color: Colors.textMuted },

  categoryChips: { gap: 8, paddingBottom: 4 },
  catChip: {
    paddingHorizontal: 14, paddingVertical: 7,
    borderRadius: 20, borderWidth: 1, borderColor: Colors.border,
    backgroundColor: Colors.cardBackground,
  },
  catChipActive:   { backgroundColor: GEMACH_COLOR, borderColor: GEMACH_COLOR },
  catChipTxt:      { fontSize: 13, color: Colors.textSecondary, fontWeight: '500' },
  catChipTxtActive: { color: Colors.white, fontWeight: '700' },

  submitBtn: {
    marginTop: 24,
    backgroundColor: GEMACH_COLOR,
    borderRadius: Radius.md,
    paddingVertical: 16,
    alignItems: 'center',
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitTxt: { fontSize: 16, fontWeight: '800', color: Colors.white },
});
