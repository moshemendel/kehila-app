import React, { useState } from 'react';
import { Text, StyleSheet, TouchableOpacity, ScrollView, Pressable, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';

/** The parts of the prayer on screen, to jump to one of them. */
export default function JumpMenu({ visible, items, onPick, onClose }: {
  visible: boolean;
  items: { title: string; line: number; head?: string }[];
  onPick: (line: number) => void;
  onClose: () => void;
}) {
  // Parts that belong to a main heading are listed under it; tapping the heading opens them.
  const [open, setOpen] = useState<string | null>(null);
  const heads: string[] = [];
  items.forEach((c) => { if (c.head && !heads.includes(c.head)) heads.push(c.head); });
  const rows: React.ReactNode[] = [];
  const done = new Set<string>();
  items.forEach((c) => {
    if (!c.head) {
      rows.push(
        <TouchableOpacity key={c.line} style={s.row} onPress={() => onPick(c.line)} accessibilityRole="button">
          <Text style={s.txt}>{c.title}</Text>
        </TouchableOpacity>,
      );
      return;
    }
    if (!done.has(c.head)) {
      done.add(c.head);
      const head = c.head;
      const isOpen = open === head;
      rows.push(
        <TouchableOpacity key={`h-${head}`} style={[s.row, s.headRow]} onPress={() => setOpen(isOpen ? null : head)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}>
          <Text style={s.txt}>{head}</Text>
          <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.textMuted} />
        </TouchableOpacity>,
      );
    }
    if (open === c.head) {
      rows.push(
        <TouchableOpacity key={c.line} style={[s.row, s.partRow]} onPress={() => onPick(c.line)} accessibilityRole="button">
          <Text style={s.part}>{c.title}</Text>
        </TouchableOpacity>,
      );
    }
  });
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.shade} onPress={onClose} accessibilityLabel={tr("סגירה")}>
        <Pressable style={s.menu} accessible={false}>
          <Text style={s.title}>{tr("מעבר אל")}</Text>
          <ScrollView>{rows}</ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  shade: { flex: 1, backgroundColor: '#00000066', justifyContent: 'center', padding: 32 },
  menu: { backgroundColor: Colors.cardBackground, borderRadius: Radius.lg, paddingVertical: 8, maxHeight: '85%' },
  title: { fontSize: 13, fontWeight: '700', color: Colors.textMuted, textAlign: 'center', paddingVertical: 6 },
  row: { paddingVertical: 11, borderTopWidth: 1, borderTopColor: Colors.border },
  headRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  partRow: { backgroundColor: Colors.background },
  part: { fontSize: 15, color: Colors.text, textAlign: 'center', writingDirection: 'rtl' },
  txt: { fontSize: 16, fontWeight: '700', color: Colors.text, textAlign: 'center', writingDirection: 'rtl' },
});
