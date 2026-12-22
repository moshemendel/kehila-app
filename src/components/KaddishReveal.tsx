import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useReadingScale } from './ReadingView';
import { Colors, Radius } from '../utils/theme';
import { tr } from '../i18n/tr';

/**
 * A Kaddish said outside the prayers — after learning, at a brit, at a house
 * dedication — is said only with a minyan. Rather than print it for everyone,
 * the reading shows a button: "יש מניין?" opens the Kaddish in place, and a
 * second tap folds it away again.
 */
export default function KaddishReveal({ title, note, accent = Colors.marriage, children }: {
  /** The Kaddish's Hebrew name, as the source calls it: קדיש דרבנן, קדיש יהא שלמא. */
  title: string;
  /** When it is said, if not plain from where it stands: "כשאומרים תהילים בלבד". */
  note?: string;
  accent?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const scale = useReadingScale();
  return (
    <View style={s.wrap}>
      <TouchableOpacity
        style={[s.btn, { borderColor: accent }, open && { backgroundColor: accent }]}
        onPress={() => setOpen((o) => !o)}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Ionicons name="people-outline" size={20 * scale} color={open ? Colors.white : accent} />
        <View style={s.labels}>
          <Text style={[s.ask, { fontSize: 15 * scale }, { color: open ? Colors.white : accent }]}>
            {tr("יש מניין?")} {title}
          </Text>
          {!open && (
            <Text style={[s.hint, { fontSize: 12 * scale }]}>
              {note ? `${note} · ` : ''}{tr("אומרים רק בעשרה. לחצו להצגת הקדיש")}
            </Text>
          )}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18 * scale} color={open ? Colors.white : accent} />
      </TouchableOpacity>
      {open && <View style={s.body}>{children}</View>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap:   { marginVertical: 10 },
  btn:    {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderWidth: 1.5, borderRadius: Radius.md, paddingVertical: 10, paddingHorizontal: 14,
    backgroundColor: Colors.cardBackground,
  },
  labels: { flex: 1 },
  ask:    { fontWeight: '700', writingDirection: 'rtl', textAlign: 'left' },
  hint:   { color: Colors.textMuted, writingDirection: 'rtl', textAlign: 'left', marginTop: 2 },
  body:   { marginTop: 12 },
});
