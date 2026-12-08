import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppAlert as Alert } from './AppAlert';
import { Colors, Spacing, Radius } from '../utils/theme';
import {
  dismissKashrutChange, kashrutChangeLabel, publishKashrutChange, type KashrutChange,
} from '../services/kashrutChanges';

/** Changes waiting to be announced, with the buttons the viewer is allowed. */
export default function PendingKashrutChanges({ changes, manager, mayPublish }: {
  changes: KashrutChange[];
  manager: boolean;
  /** A mashgiach where the city allows it; a manager always may. */
  mayPublish: boolean;
}) {
  const [busy, setBusy] = useState('');
  if (changes.length === 0) return null;

  function ask(change: KashrutChange, publish: boolean) {
    Alert.alert(
      publish ? 'פרסום לתושבים' : 'בלי לפרסם',
      publish ? `${change.businessName} — ${kashrutChangeLabel(change)}` : 'להסיר מהרשימה בלי לפרסם?',
      [
        { text: 'ביטול', style: 'cancel' },
        {
          text: publish ? 'פרסם' : 'הסר',
          onPress: async () => {
            setBusy(change.id);
            try {
              await (publish ? publishKashrutChange : dismissKashrutChange)(change.id);
            } catch (e: any) {
              Alert.alert('שגיאה', e.message);
            } finally {
              setBusy('');
            }
          },
        },
      ],
    );
  }

  return (
    <View style={s.box}>
      <Text style={s.title}>שינויי כשרות שעוד לא פורסמו ({changes.length})</Text>
      {changes.map((c) => (
        <View key={c.id} style={s.row}>
          <Ionicons
            name={c.direction === 'down' ? 'warning-outline' : 'arrow-up-circle-outline'}
            size={18}
            color={c.direction === 'down' ? Colors.danger : Colors.success}
          />
          <View style={{ flex: 1 }}>
            <Text style={s.name}>{c.businessName}</Text>
            <Text style={s.what}>{kashrutChangeLabel(c)}</Text>
          </View>
          {manager || (mayPublish && c.kind !== 'added') ? (
            <TouchableOpacity style={[s.btn, busy === c.id && { opacity: 0.5 }]} disabled={busy === c.id} onPress={() => ask(c, true)}>
              <Text style={s.btnText}>פרסם</Text>
            </TouchableOpacity>
          ) : (
            <Text style={s.what}>ממתין לאחראי הכשרות</Text>
          )}
          {manager && (
            <TouchableOpacity disabled={busy === c.id} onPress={() => ask(c, false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  box:     { borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.lg, backgroundColor: Colors.white, padding: Spacing.md, marginBottom: Spacing.md, gap: Spacing.sm },
  title:   { fontSize: 14, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  row:     { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name:    { fontSize: 13, fontWeight: '600', color: Colors.text, textAlign: 'left' },
  what:    { fontSize: 12, color: Colors.textSecondary, textAlign: 'left' },
  btn:     { backgroundColor: Colors.success, borderRadius: Radius.full, paddingHorizontal: 14, paddingVertical: 6 },
  btnText: { color: Colors.white, fontSize: 12, fontWeight: '700' },
});
