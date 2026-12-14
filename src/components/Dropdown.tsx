import React, { useState } from 'react';
import { Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import SelectSheet from './SelectSheet';
import { Colors, Spacing, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';

interface Props {
  value?: string;
  placeholder: string;
  options: string[];
  onSelect: (v: string) => void;
  /** Multi-select: the chosen options. Tapping a row toggles it (onSelect gets
   *  the row) and the list stays open until "סיום". */
  values?: string[];
  /** Title of the list sheet; defaults to the placeholder. */
  title?: string;
  /** Optional "+ הוסף לרשימה"; gets whatever was typed in the search box. */
  onAddNew?: (query: string) => void;
  addLabel?: string;
  accentColor?: string;
  /** Off for a short fixed list. */
  searchable?: boolean;
  /** No frame: for a dropdown sitting in a row of plain label/value fields. */
  plain?: boolean;
}

/** Compact dropdown: a field that opens the shared list sheet. */
export default function Dropdown({
  value, placeholder, options, onSelect, values, onAddNew, addLabel = tr("הוסף לרשימה"),
  accentColor = Colors.primary, plain = false, title, searchable,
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

      <SelectSheet
        visible={open}
        title={title ?? placeholder}
        options={options}
        selected={multi ? values : value ? [value] : []}
        multi={multi}
        onSelect={onSelect}
        onClose={() => setOpen(false)}
        addRow={onAddNew ? {
          label: () => addLabel,
          onPress: (query) => { setOpen(false); onAddNew(query); },
        } : undefined}
        accentColor={accentColor}
        searchable={searchable}
      />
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
});
