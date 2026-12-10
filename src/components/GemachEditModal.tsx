import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  TextInput, TouchableOpacity, ActivityIndicator, Switch,
} from 'react-native';
import { AppAlert as Alert } from './AppAlert';

import BottomSheetModal from './BottomSheetModal';
import { Ionicons } from '@expo/vector-icons';
import { doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { Colors, Spacing, Radius } from '../utils/theme';
import { Gemach, GemachCategory } from '../types';
import TimeRangePicker from './TimeRangePicker';
import { useNeighborhoodOptions } from '../hooks/useNeighborhoodOptions';
import NeighborhoodPickerModal from './NeighborhoodPickerModal';
import { tr } from '../i18n/tr';

const GEMACH_COLOR = Colors.gemachDeep;

const CATEGORIES: { key: GemachCategory; label: string; icon: string }[] = [
  { key: 'clothing',  get label() { return tr("ביגוד"); },       icon: 'shirt-outline' },
  { key: 'baby',      get label() { return tr("תינוקות"); },     icon: 'happy-outline' },
  { key: 'medical',   get label() { return tr("ציוד רפואי"); },  icon: 'medkit-outline' },
  { key: 'food',      get label() { return tr("מזון"); },         icon: 'nutrition-outline' },
  { key: 'books',     get label() { return tr("ספרים"); },        icon: 'book-outline' },
  { key: 'wedding',   get label() { return tr("חתנות"); },        icon: 'heart-outline' },
  { key: 'household', get label() { return tr("ציוד בית"); },     icon: 'home-outline' },
  { key: 'tools',     get label() { return tr("כלים"); },         icon: 'construct-outline' },
  { key: 'other',     get label() { return tr("אחר"); },          icon: 'apps-outline' },
];

interface Props {
  gemach: Gemach;
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}

export default function GemachEditModal({ gemach, visible, onClose, onSaved, onDeleted }: Props) {
  const [name,         setName]         = useState(gemach.name);
  const [category,     setCategory]     = useState<GemachCategory>(gemach.category);
  const [contactName,  setContactName]  = useState(gemach.contactName ?? '');
  const [phone,        setPhone]        = useState(gemach.phone ?? '');
  const [neighborhood, setNeighborhood] = useState(gemach.neighborhood ?? '');
  const [hours,        setHours]        = useState(gemach.hours ?? '');
  const [description,  setDescription]  = useState(gemach.description ?? '');
  const [isActive,     setIsActive]     = useState(gemach.isActive);
  const [saving,       setSaving]       = useState(false);
  const { options: neighborhoodOptions, addOption: addNeighborhood, canAdd: canAddNeighborhood } = useNeighborhoodOptions(gemach.cityId);
  const [neighborhoodPickerOpen, setNeighborhoodPickerOpen] = useState(false);

  // Re-seed the form whenever a different gemach (or a fresh copy) is opened.
  useEffect(() => {
    if (!visible) return;
    setName(gemach.name);
    setCategory(gemach.category);
    setContactName(gemach.contactName ?? '');
    setPhone(gemach.phone ?? '');
    setNeighborhood(gemach.neighborhood ?? '');
    setHours(gemach.hours ?? '');
    setDescription(gemach.description ?? '');
    setIsActive(gemach.isActive);
  }, [visible, gemach]);

  async function handleSave() {
    if (!name.trim()) { Alert.alert(tr("שגיאה"), tr("יש להזין שם גמ\"ח")); return; }
    setSaving(true);
    try {
      await updateDoc(doc(db, 'gemachs', gemach.id), {
        name: name.trim(),
        category,
        contactName: contactName.trim() || null,
        phone: phone.trim() || null,
        neighborhood: neighborhood.trim() || null,
        hours: hours.trim() || null,
        description: description.trim() || null,
        isActive,
      });
      onSaved();
      onClose();
    } catch (e: any) {
      Alert.alert(tr("שגיאה"), e.message ?? tr("לא ניתן לשמור"));
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    Alert.alert(tr("מחיקת גמ\"ח"), tr("למחוק את \"{{name}}\"?", { name: gemach.name }), [
      { text: tr("ביטול"), style: 'cancel' },
      {
        text: tr("מחק"), style: 'destructive',
        onPress: async () => {
          try {
            await deleteDoc(doc(db, 'gemachs', gemach.id));
            onDeleted();
            onClose();
          } catch (e: any) {
            Alert.alert(tr("שגיאה"), e.message ?? tr("לא ניתן למחוק"));
          }
        },
      },
    ]);
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      title={tr("עריכת הגמ\"ח שלי")}
      maxHeight="85%"
      avoidKeyboard
    >
      <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
        <Text style={s.label}>{tr("שם הגמ\"ח *")}</Text>
        <TextInput scrollEnabled={false} style={s.input} value={name} onChangeText={setName}
          placeholderTextColor={Colors.textMuted} textAlign="right" />

        <Text style={s.label}>{tr("קטגוריה")}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.catRow}>
          {CATEGORIES.map(({ key, label, icon }) => {
            const active = category === key;
            return (
              <TouchableOpacity
                key={key}
                style={[s.catChip, active && s.catChipActive]}
                onPress={() => setCategory(key)}
              >
                <Ionicons name={icon as any} size={13} color={active ? Colors.white : GEMACH_COLOR} />
                <Text style={[s.catChipTxt, active && s.catChipTxtActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={s.rowTwo}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{tr("שם איש קשר")}</Text>
            <TextInput scrollEnabled={false} style={s.input} value={contactName} onChangeText={setContactName}
              placeholderTextColor={Colors.textMuted} textAlign="right" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{tr("טלפון")}</Text>
            <TextInput scrollEnabled={false} style={s.input} value={phone} onChangeText={setPhone}
              placeholderTextColor={Colors.textMuted} textAlign="right" keyboardType="phone-pad" />
          </View>
        </View>

        <Text style={s.label}>{tr("שכונה")}</Text>
        <TouchableOpacity style={s.dropdownField} onPress={() => setNeighborhoodPickerOpen(true)} activeOpacity={0.7}>
          <Text style={neighborhood ? s.dropdownValue : s.dropdownPlaceholder}>
            {neighborhood || tr("בחר שכונה")}
          </Text>
          <Ionicons name="chevron-down" size={18} color={Colors.textMuted} />
        </TouchableOpacity>

        <NeighborhoodPickerModal
          visible={neighborhoodPickerOpen}
          options={neighborhoodOptions}
          selected={neighborhood || undefined}
          canAdd={canAddNeighborhood}
          onSelect={(name) => setNeighborhood(name ?? '')}
          onAddNew={addNeighborhood}
          onClose={() => setNeighborhoodPickerOpen(false)}
        />

        <Text style={s.label}>{tr("שעות פעילות")}</Text>
        <TimeRangePicker value={hours} onChange={setHours} />

        <Text style={s.label}>{tr("תיאור")}</Text>
        <TextInput scrollEnabled={false} style={[s.input, s.textarea]} value={description} onChangeText={setDescription}
          placeholderTextColor={Colors.textMuted} textAlign="right" multiline textAlignVertical="top" />

        <View style={s.activeRow}>
          <Switch value={isActive} onValueChange={setIsActive} trackColor={{ true: GEMACH_COLOR }} thumbColor={Colors.white} />
          <Text style={s.activeLabel}>{isActive ? tr("פעיל — מוצג ברשימה") : tr("לא פעיל — מוסתר מהרשימה")}</Text>
        </View>

        <TouchableOpacity style={s.saveBtn} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color={Colors.white} /> : <Text style={s.saveBtnTxt}>{tr("שמור")}</Text>}
        </TouchableOpacity>

        <TouchableOpacity style={s.deleteBtn} onPress={handleDelete}>
          <Ionicons name="trash-outline" size={16} color={Colors.danger} />
          <Text style={s.deleteBtnTxt}>{tr("מחק גמ\"ח")}</Text>
        </TouchableOpacity>
  </ScrollView>
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({

  form: { padding: Spacing.md, paddingTop: 4, gap: 4 },
  label: { fontSize: 12, fontWeight: '700', color: Colors.textMuted, marginTop: 12, marginBottom: 6 },

  input: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.md, paddingVertical: 10,
    fontSize: 15, color: Colors.text,
  },
  textarea: { height: 80, paddingTop: 10 },

  rowTwo: { flexDirection: 'row', gap: Spacing.md },

  catRow: { gap: 8, paddingVertical: 4 },
  dropdownField: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: Colors.background,
    borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: Spacing.md, paddingVertical: 12,
  },
  dropdownValue: { fontSize: 15, color: Colors.text },
  dropdownPlaceholder: { fontSize: 15, color: Colors.textMuted },
  catChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 7,
    borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border,
  },
  catChipActive: { backgroundColor: GEMACH_COLOR, borderColor: GEMACH_COLOR },
  catChipTxt: { fontSize: 13, color: Colors.textSecondary, fontWeight: '600' },
  catChipTxtActive: { color: Colors.white },

  activeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  activeLabel: { fontSize: 13, color: Colors.textSecondary, flex: 1 },

  saveBtn: {
    marginTop: 20, backgroundColor: GEMACH_COLOR, borderRadius: Radius.md,
    paddingVertical: 14, alignItems: 'center',
  },
  saveBtnTxt: { fontSize: 16, fontWeight: '800', color: Colors.white },

  deleteBtn: {
    marginTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 12, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.danger,
  },
  deleteBtnTxt: { fontSize: 14, fontWeight: '700', color: Colors.danger },
});
