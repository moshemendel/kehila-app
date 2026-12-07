import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TextInput,
  TouchableOpacity, ActivityIndicator, ScrollView,
} from 'react-native';
import { AppAlert as Alert } from './AppAlert';

import BottomSheetModal from './BottomSheetModal';
import AddressField from './AddressField';
import Dropdown from './Dropdown';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, Shadow } from '../utils/theme';
import { tr } from '../i18n/tr';

export interface AddFieldDef {
  key: string;
  label: string;
  placeholder?: string;
  /** select / multiselect: chips, for short fixed choices. multidropdown: a
   *  dropdown, for lists that grow (like nusach).
   *  address: street (official list of the city's locality) + number; needs cityId. */
  type?: 'text' | 'select' | 'multiselect' | 'multidropdown' | 'address';
  options?: { value: string; label: string }[];
  required?: boolean;
}

// multiselect values are stored as a comma-joined string in the values map
const splitMulti = (v?: string) => (v ?? '').split(',').filter(Boolean);

interface Props {
  visible: boolean;
  title: string;
  accentColor?: string;
  fields: AddFieldDef[];
  submitting?: boolean;
  inline?: boolean;
  /** For 'address' fields: the city whose official street list to offer. */
  cityId?: string;
  onSubmit: (values: Record<string, string>) => void;
  onClose: () => void;
}

/** Lightweight "create new item" form — text inputs + chip selects.
 *  inline=true → renders as a card in the parent ScrollView (no modal overlay).
 *  inline=false (default) → bottom sheet modal. */
export default function AddItemModal({
  visible, title, accentColor = Colors.primary, fields, submitting, inline = false, cityId, onSubmit, onClose,
}: Props) {
  const [values, setValues] = useState<Record<string, string>>({});

  function set(key: string, v: string) {
    setValues((p) => ({ ...p, [key]: v }));
  }

  function toggleMulti(key: string, v: string) {
    setValues((p) => {
      const cur = splitMulti(p[key]);
      const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
      return { ...p, [key]: next.join(',') };
    });
  }

  function handleSubmit() {
    for (const f of fields) {
      if (f.required && !values[f.key]?.trim()) {
        Alert.alert(tr("שדה חסר"), tr("יש למלא: {{label}}", { label: f.label }));
        return;
      }
    }
    onSubmit(values);
  }

  // Reset values whenever the modal is freshly opened
  function handleClose() {
    setValues({});
    onClose();
  }

  const formContent = (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" style={inline ? undefined : { maxHeight: 420 }}>
        {fields.map((f) => (
          <View key={f.key} style={s.field}>
            <Text style={s.label}>
              {f.label}{f.required ? ' *' : ''}
            </Text>

            {f.type === 'select' || f.type === 'multiselect' ? (
              <View style={s.chipRow}>
                {f.options?.map((opt) => {
                  const active = f.type === 'multiselect'
                    ? splitMulti(values[f.key]).includes(opt.value)
                    : values[f.key] === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      style={[s.chip, active && { backgroundColor: accentColor, borderColor: accentColor }]}
                      onPress={() => f.type === 'multiselect' ? toggleMulti(f.key, opt.value) : set(f.key, opt.value)}
                    >
                      <Text style={[s.chipTxt, active && { color: '#fff' }]}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : f.type === 'multidropdown' ? (
              <Dropdown
                placeholder={f.placeholder ?? f.label}
                options={(f.options ?? []).map((o) => o.label)}
                values={splitMulti(values[f.key]).map((v) => f.options?.find((o) => o.value === v)?.label ?? v)}
                onSelect={(label) => toggleMulti(f.key, f.options?.find((o) => o.label === label)?.value ?? label)}
                accentColor={accentColor}
              />
            ) : f.type === 'address' ? (
              <AddressField value={values[f.key] ?? ''} onChange={(v) => set(f.key, v)}
                cityId={cityId} inputStyle={s.input} />
            ) : (
              <TextInput scrollEnabled={false}
                style={s.input}
                value={values[f.key] ?? ''}
                onChangeText={(v) => set(f.key, v)}
                placeholder={f.placeholder}
                placeholderTextColor={Colors.textMuted}
                textAlign="right"
              />
            )}
          </View>
        ))}
      </ScrollView>

      <View style={s.btnRow}>
        <TouchableOpacity style={s.cancelBtn} onPress={handleClose} disabled={submitting}>
          <Text style={s.cancelTxt}>{tr("ביטול")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.createBtn, { backgroundColor: accentColor }, submitting && { opacity: 0.7 }]}
          onPress={handleSubmit}
          disabled={submitting}
        >
          {submitting
            ? <ActivityIndicator size="small" color="#fff" />
            : <><Ionicons name="add" size={18} color="#fff" /><Text style={s.createTxt}>{tr("צור")}</Text></>}
        </TouchableOpacity>
      </View>
    </>
  );

  if (inline) {
    if (!visible) return null;
    return (
      <View style={s.inlineCard}>
        <Text style={[s.title, { color: accentColor }]}>{title}</Text>
        {formContent}
      </View>
    );
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={handleClose}
      closeOnBackdropPress={false}
      sheetStyle={s.sheetPad}
    >
      <Text style={[s.title, { color: accentColor }]}>{title}</Text>
      {formContent}
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({
  sheetPad: { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  inlineCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
    ...Shadow.card,
  },
  title:  { fontSize: 18, fontWeight: '800', marginBottom: 4 },

  field:  { marginBottom: Spacing.sm },
  label:  { fontSize: 13, color: Colors.textSecondary, fontWeight: '600', marginBottom: 6 },
  input: {
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md, paddingVertical: 11,
    fontSize: 15, color: Colors.text, backgroundColor: Colors.background,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: Radius.full,
    borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.background,
  },
  chipTxt: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary },

  btnRow:    { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  cancelBtn: { flex: 1, paddingVertical: 13, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.border, alignItems: 'center' },
  cancelTxt: { fontSize: 15, fontWeight: '700', color: Colors.textSecondary },
  createBtn: { flex: 1, flexDirection: 'row', gap: 6, paddingVertical: 13, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  createTxt: { fontSize: 15, fontWeight: '700', color: '#fff' },
});
