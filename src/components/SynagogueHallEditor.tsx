import React, { MutableRefObject, useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Switch, ActivityIndicator, StyleSheet } from 'react-native';
import { AppAlert as Alert } from './AppAlert';
import { Synagogue } from '../types';
import { deleteHall, saveSynagogueHall, useStoredHalls } from '../services/halls';
import { Colors, Spacing, Radius } from '../utils/theme';

/** What the screen around the editor needs in order to save the hall with it. */
export interface HallSaver {
  /** Why the hall cannot be saved as typed, or null. */
  problem: () => string | null;
  save: () => Promise<void>;
}

/**
 * The gabbai's "hall for rent" block. The hall is a document of its own, so it
 * has its own button; it also reports unsaved changes and hands out its save,
 * so the synagogue's main save and exit warning cover it too.
 * Admin screen, so Hebrew only.
 */
export default function SynagogueHallEditor({ synagogue, saverRef, onDirtyChange }: {
  synagogue: Synagogue;
  saverRef: MutableRefObject<HallSaver | null>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const hall = useStoredHalls(synagogue.cityId).find((h) => h.id === synagogue.id);
  const [on, setOn] = useState(false);
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [capacity, setCapacity] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setOn(!!hall);
    setContactName(hall?.contactName ?? '');
    setPhone(hall?.phone ?? '');
    setCapacity(hall?.capacity ? String(hall.capacity) : '');
    setNotes(hall?.notes ?? '');
  }, [hall?.id, hall?.contactName, hall?.phone, hall?.capacity, hall?.notes]);

  const dirty = on !== !!hall || (on && (
    contactName.trim() !== (hall?.contactName ?? '')
    || phone.trim() !== (hall?.phone ?? '')
    || (Number(capacity) || 0) !== (hall?.capacity ?? 0)
    || notes.trim() !== (hall?.notes ?? '')
  ));
  useEffect(() => { onDirtyChange(dirty); }, [dirty]);

  const problem = () => (dirty && on && !phone.trim() ? 'יש להזין טלפון של איש הקשר לאולם' : null);

  async function persist() {
    if (on) {
      await saveSynagogueHall({
        cityId: synagogue.cityId, synagogueId: synagogue.id, name: synagogue.name,
        neighborhood: synagogue.neighborhood, contactName: contactName.trim(), phone: phone.trim(),
        capacity: Number(capacity) || undefined, notes: notes.trim(),
      });
    } else if (hall) {
      await deleteHall(hall.id);
    }
  }
  saverRef.current = { problem, save: async () => { if (dirty) await persist(); } };

  async function save() {
    const why = problem();
    if (why) { Alert.alert('חסר טלפון', why); return; }
    setSaving(true);
    try {
      await persist();
      Alert.alert('✓ נשמר', on ? 'פרטי האולם עודכנו' : 'האולם הוסר מהרשימה');
    } catch (e: any) {
      Alert.alert('שגיאה', e.message ?? 'לא ניתן לשמור');
    } finally {
      setSaving(false);
    }
  }

  const input = (value: string, set: (v: string) => void, placeholder: string, numeric?: boolean) => (
    <TextInput scrollEnabled={false} style={s.input} value={value} onChangeText={set} placeholder={placeholder}
      placeholderTextColor={Colors.textMuted} textAlign="right" keyboardType={numeric ? 'phone-pad' : 'default'} />
  );

  return (
    <View style={s.card}>
      <View style={s.row}>
        <Text style={s.label}>יש אולם להשכרה</Text>
        <Switch value={on} onValueChange={setOn} />
      </View>
      {on && (
        <>
          {input(contactName, setContactName, 'איש קשר')}
          {input(phone, setPhone, 'טלפון', true)}
          {input(capacity, setCapacity, 'מספר מקומות (לא חובה)', true)}
          {input(notes, setNotes, 'הערות, למשל: חלבי ופרווה בלבד')}
          <Text style={s.hint}>השם והטלפון יוצגו לכל משתמשי האפליקציה.</Text>
        </>
      )}
      {(on || !!hall) && (
        <TouchableOpacity style={s.btn} onPress={save} disabled={saving}>
          {saving ? <ActivityIndicator color={Colors.white} /> : <Text style={s.btnTxt}>שמירת פרטי האולם</Text>}
        </TouchableOpacity>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card:   { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
  row:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label:  { fontSize: 15, color: Colors.text, fontWeight: '600' },
  input:  { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text },
  hint:   { fontSize: 12, color: Colors.textMuted },
  btn:    { backgroundColor: Colors.primary, borderRadius: Radius.sm, paddingVertical: 12, alignItems: 'center' },
  btnTxt: { color: Colors.white, fontWeight: '700', fontSize: 14 },
});
