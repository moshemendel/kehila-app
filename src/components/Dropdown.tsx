import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, Shadow } from '../utils/theme';
import { tr } from '../i18n/tr';

interface Props {
  value?: string;
  placeholder: string;
  options: string[];
  onSelect: (v: string) => void;
  /** Multi-select: the chosen options. Tapping a row toggles it (onSelect gets
   *  the row) and the list stays open until "סיום". */
  values?: string[];
  onAddNew?: () => void;      // optional "+ הוסף לרשימה"
  addLabel?: string;
  accentColor?: string;
  /** No frame: for a dropdown sitting in a row of plain label/value fields. */
  plain?: boolean;
}

/** Compact dropdown: a field that opens a modal list (with optional "add"). */
export default function Dropdown({
  value, placeholder, options, onSelect, values, onAddNew, addLabel = tr("הוסף לרשימה"),
  accentColor = Colors.kosher, plain = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const multi = values !== undefined;
  const shown = multi ? values.join(', ') : value;

  return (
    <>
      <TouchableOpacity style={[s.field, plain && s.fieldPlain]} onPress={() => setOpen(true)} activeOpacity={0.7}>
        <Text style={[s.value, plain && s.valuePlain, !shown && s.placeholder]} numberOfLines={1}>{shown || placeholder}</Text>
        <Ionicons name="chevron-down" size={16} color={Colors.textMuted} />
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={s.overlay} activeOpacity={1} onPress={() => setOpen(false)}>
          <View style={s.sheet}>
            <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
              {options.map((o) => {
                const active = multi ? values.includes(o) : o === value;
                return (
                  <TouchableOpacity key={o} style={s.row}
                    onPress={() => { onSelect(o); if (!multi) setOpen(false); }}>
                    {active && <Ionicons name="checkmark" size={18} color={accentColor} />}
                    <Text style={[s.rowTxt, active && { color: accentColor, fontWeight: '800' }]}>{o}</Text>
                  </TouchableOpacity>
                );
              })}
              {onAddNew && (
                <TouchableOpacity
                  style={[s.row, s.addRow]}
                  onPress={() => { setOpen(false); onAddNew(); }}
                >
                  <Ionicons name="add" size={18} color={accentColor} />
                  <Text style={[s.rowTxt, { color: accentColor, fontWeight: '700' }]}>{addLabel}</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
            {multi && (
              <TouchableOpacity style={[s.done, { backgroundColor: accentColor }]} onPress={() => setOpen(false)}>
                <Text style={s.doneTxt}>{tr("סיום")}</Text>
              </TouchableOpacity>
            )}
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  field: {
    flexDirection:     'row',
    alignItems:        'center',
    justifyContent:    'space-between',
    gap:               8,
    borderWidth:       1.5,
    borderColor:       Colors.border,
    borderRadius:      Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical:   11,
    backgroundColor:   Colors.background,
  },
  fieldPlain:  { borderWidth: 0, backgroundColor: 'transparent', paddingHorizontal: 0, paddingVertical: 0 },
  value:       { flex: 1, fontSize: 15, color: Colors.text, fontWeight: '600' },
  valuePlain:  { fontWeight: '400' },
  placeholder: { color: Colors.textMuted, fontWeight: '400' },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: Spacing.lg },
  sheet:   { backgroundColor: Colors.cardBackground, borderRadius: Radius.lg, overflow: 'hidden', ...Shadow.card, shadowOpacity: 0.2, elevation: 10 },
  row:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, paddingHorizontal: Spacing.lg, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: Colors.border },
  rowTxt:  { fontSize: 15, color: Colors.text },
  addRow:  { backgroundColor: Colors.background },
  done:    { paddingVertical: 13, alignItems: 'center' },
  doneTxt: { color: Colors.white, fontSize: 15, fontWeight: '700' },
});
