import React, { useState, useMemo, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  FlatList, TextInput, Keyboard, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import BottomSheetModal from './BottomSheetModal';
import { Colors, Spacing, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';

// The one picker list in the app: bottom sheet, search, tap-to-select. Every
// dropdown renders through it so they all look and behave the same.
interface Props {
  visible: boolean;
  title: string;
  options: string[];
  /** When the options are ids: the text shown (and searched) for each one. */
  labelFor?: (option: string) => string;
  /** Small second line under a row. */
  subtitleFor?: (option: string) => string | undefined;
  /** Mark before the text, e.g. a status dot. */
  leadingFor?: (option: string) => React.ReactNode;
  /** The chosen options (single-select passes zero or one). */
  selected: string[];
  /** Tapping a row toggles it and the sheet stays open until "סיום". */
  multi?: boolean;
  onSelect: (option: string) => void;
  onClose: () => void;
  /** Single-select: shows "נקה בחירה" while something is chosen. */
  onClear?: () => void;
  /** The add row under the list; gets the typed search text. */
  addRow?: {
    label: (query: string) => string;
    onPress: (query: string) => void;
    /** Show only once the user typed a name that is not on the list. */
    onlyForNewQuery?: boolean;
    disabled?: boolean;
  };
  /** Off for a short fixed list, where searching is noise. */
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  noMatchText?: (query: string) => string;
  accentColor?: string;
}

export default function SelectSheet({
  visible, title, options, selected, multi = false, onSelect, onClose, onClear, addRow,
  labelFor = (o) => o, subtitleFor, leadingFor, searchable = true,
  searchPlaceholder = tr("חיפוש..."), emptyText = tr("אין אפשרויות ברשימה"),
  noMatchText = () => tr("לא נמצאו תוצאות"), accentColor = Colors.primary,
}: Props) {
  const [query, setQuery] = useState('');

  useEffect(() => { if (visible) setQuery(''); }, [visible]);

  // Android edge-to-edge reports the keyboard height without the navigation bar,
  // which left the bottom of the sheet ("סיום") partly behind the keyboard.
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android' || !visible) return;
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); setKeyboardOpen(false); };
  }, [visible]);

  const filtered = useMemo(() => {
    if (!query.trim()) return options;
    const q = query.trim().toLowerCase();
    return options.filter((o) => labelFor(o).toLowerCase().includes(q));
  }, [options, query, labelFor]);

  const trimmedQuery = query.trim();
  const showAdd = !!addRow && (!addRow.onlyForNewQuery || (
    trimmedQuery.length > 0 && !options.some((o) => labelFor(o).toLowerCase() === trimmedQuery.toLowerCase())
  ));

  function handleClose() {
    setQuery('');
    onClose();
  }

  return (
    <BottomSheetModal
      visible={visible}
      onClose={handleClose}
      title={title}
      avoidKeyboard
      sheetStyle={keyboardOpen ? { paddingBottom: insets.bottom + 8 } : undefined}
    >
      {searchable && (
        <View style={s.searchRow}>
          <Ionicons name="search-outline" size={16} color={Colors.textMuted} />
          <TextInput scrollEnabled={false}
            style={s.searchInput}
            placeholder={searchPlaceholder}
            value={query}
            onChangeText={setQuery}
            placeholderTextColor={Colors.textMuted}
            textAlign="right"
            autoCorrect={false}
            autoCapitalize="none"
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      )}

      <FlatList
        style={s.list}
        data={filtered}
        extraData={selected}
        keyExtractor={(item) => item}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={() => <View style={s.divider} />}
        ListHeaderComponent={
          onClear && selected.length > 0 ? (
            <TouchableOpacity style={s.clearRow} onPress={() => { onClear(); handleClose(); }}>
              <Ionicons name="close-circle-outline" size={18} color={Colors.textSecondary} />
              <Text style={s.clearText}>{tr("נקה בחירה")}</Text>
            </TouchableOpacity>
          ) : null
        }
        ListFooterComponent={
          showAdd ? (
            <TouchableOpacity style={s.addRow} onPress={() => addRow!.onPress(trimmedQuery)} disabled={addRow!.disabled}>
              <Ionicons name="add-circle-outline" size={18} color={accentColor} />
              <Text style={[s.addText, { color: accentColor }]}>{addRow!.label(trimmedQuery)}</Text>
            </TouchableOpacity>
          ) : null
        }
        ListEmptyComponent={
          !showAdd ? (
            <View style={s.empty}>
              <Ionicons name="search-outline" size={36} color={Colors.textMuted} />
              <Text style={s.emptyText}>{trimmedQuery ? noMatchText(trimmedQuery) : emptyText}</Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          const active = selected.includes(item);
          const subtitle = subtitleFor?.(item);
          return (
            <TouchableOpacity
              style={[s.row, active && { backgroundColor: accentColor + '0C' }]}
              onPress={() => { onSelect(item); if (!multi) handleClose(); }}
              activeOpacity={0.7}
              accessibilityRole={multi ? 'checkbox' : 'button'}
              accessibilityState={multi ? { checked: active } : { selected: active }}
            >
              {leadingFor?.(item)}
              <View style={s.rowBody}>
                <Text style={[s.rowText, active && { color: accentColor }]}>{labelFor(item)}</Text>
                {!!subtitle && <Text style={s.rowSub}>{subtitle}</Text>}
              </View>
              {/* Multi-select keeps an empty circle, so it reads as "pick several". */}
              {(active || multi) && (
                <Ionicons
                  name={active ? 'checkmark-circle' : 'ellipse-outline'}
                  size={20}
                  color={active ? accentColor : Colors.border}
                />
              )}
            </TouchableOpacity>
          );
        }}
      />

      {multi && (
        <TouchableOpacity style={[s.done, { backgroundColor: accentColor }]} onPress={handleClose}>
          <Text style={s.doneText}>{tr("סיום")}</Text>
        </TouchableOpacity>
      )}
    </BottomSheetModal>
  );
}

const s = StyleSheet.create({
  searchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    marginHorizontal: Spacing.lg, marginBottom: 6,
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, paddingVertical: 9,
    backgroundColor: Colors.background,
  },
  searchInput: { flex: 1, fontSize: 14, color: Colors.text },

  // Shrinks inside the sheet's height cap so "סיום" below it stays on screen.
  list: { flexGrow: 0, flexShrink: 1 },

  clearRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: Spacing.lg, paddingVertical: 12 },
  clearText: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary },

  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: Spacing.lg, paddingVertical: 14 },
  addText: { fontSize: 14, fontWeight: '700' },

  row:     { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: Spacing.lg, paddingVertical: 13 },
  rowBody: { flex: 1 },
  rowText: { fontSize: 15, fontWeight: '600', color: Colors.text },
  rowSub:  { fontSize: 12.5, color: Colors.textSecondary, marginTop: 2 },
  divider: { height: 1, backgroundColor: Colors.border, marginHorizontal: Spacing.lg },

  done:     { marginHorizontal: Spacing.lg, marginTop: 8, paddingVertical: 13, borderRadius: Radius.md, alignItems: 'center' },
  doneText: { color: Colors.white, fontSize: 15, fontWeight: '700' },

  empty:     { alignItems: 'center', paddingVertical: 28, gap: 8, paddingHorizontal: Spacing.lg },
  emptyText: { fontSize: 14, fontWeight: '600', color: Colors.textSecondary, textAlign: 'center' },
});
