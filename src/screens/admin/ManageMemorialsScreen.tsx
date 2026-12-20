/** The shul's yahrzeit list. Its wall screen announces each name in the week of the date. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import BottomSheetModal from '../../components/BottomSheetModal';
import { AppAlert as Alert } from '../../components/AppAlert';
import Dropdown from '../../components/Dropdown';
import { deleteMemorial, saveMemorial, watchMemorials } from '../../services/community';
import { Memorial } from '../../types';
import {
  HDate, civilToHDate, dateToHDate, daysInMonth, formatHDate, hdateToDate, hebrewDayLabel, hebrewYearLabel, monthName, monthsOf,
} from '../../utils/aveilut';
import { toDateKey } from '../../utils/charges';
import { Colors, Radius, Spacing } from '../../utils/theme';

type Form = { id: string | null; name: string; gender?: 'm' | 'f'; year: number; month: number; day: number };
const GENDERS = [['m', 'זכר'], ['f', 'נקבה']] as const;
const EMPTY: Form = { id: null, name: '', year: 0, month: 0, day: 0 };
/** Stored as a civil date plus "after sunset", the shape the console writes too. */
const hdateOf = (m: Memorial): HDate => civilToHDate(new Date(`${m.date}T12:00:00`), m.afterSunset);

export default function ManageMemorialsScreen() {
  const { synagogueId } = useRoute<any>().params;
  const [list, setList] = useState<Memorial[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => watchMemorials(synagogueId, setList, () => setDenied(true)), [synagogueId]);

  if (denied) return <Text style={s.empty}>טעינת האזכרות נכשלה.</Text>;
  if (!list) return <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />;

  const failed = () => Alert.alert('שגיאה', 'הפעולה נכשלה. נסו שוב.');
  const thisYear = dateToHDate(new Date()).year;
  const years = Array.from({ length: 121 }, (_, i) => thisYear - i);
  // Until a year is picked, offer a leap year's months and the 30 days of a full one.
  const months = monthsOf(form?.year || 5784);
  const dayCount = form?.year && form.month ? daysInMonth(form.year, form.month) : 30;
  const days = Array.from({ length: dayCount }, (_, i) => i + 1);
  const ready = !!form?.name.trim() && !!form.year && !!form.month && !!form.day;
  const shown = list.filter((m) => m.name.includes(search.trim()));

  function change(next: Partial<Form>) {
    const f = { ...form!, ...next };
    // The second Adar does not exist in a plain year, nor day 30 in a short month.
    if (f.year && f.month === 13 && !monthsOf(f.year).some((m) => m.value === 13)) f.month = 12;
    if (f.year && f.month && f.day) f.day = Math.min(f.day, daysInMonth(f.year, f.month));
    setForm(f);
  }

  async function save() {
    if (!ready || busy) return;
    setBusy(true);
    try {
      await saveMemorial(synagogueId, form!.id, {
        name: form!.name.trim(), date: toDateKey(hdateToDate(form!)), afterSunset: false,
        ...(form!.gender ? { gender: form!.gender } : {}),
      });
      setForm(null);
    } catch { failed(); } finally { setBusy(false); }
  }

  function remove(id: string, name: string) {
    Alert.alert('מחיקת אזכרה', `למחוק את האזכרה של ${name}?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחיקה', style: 'destructive', onPress: () => { deleteMemorial(synagogueId, id).then(() => setForm(null)).catch(failed); } },
    ]);
  }

  return (
    <>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <TouchableOpacity style={s.button} onPress={() => setForm(EMPTY)}>
          <Text style={s.buttonTxt}>+ הוספת אזכרה</Text>
        </TouchableOpacity>
        <Text style={s.sub}>השם מוצג במסך בית הכנסת בשבוע שלפני יום האזכרה. הרשימה פתוחה לקריאה לכל, כמו לוח על הקיר.</Text>
        {list.length > 8 && (
          <TextInput style={s.input} value={search} onChangeText={setSearch} placeholder="חיפוש לפי שם"
            placeholderTextColor={Colors.textMuted} />
        )}
        {shown.map((m) => (
          <TouchableOpacity key={m.id} style={s.card}
            onPress={() => setForm({ id: m.id, name: m.name, gender: m.gender, ...hdateOf(m) })}>
            <Text style={s.name}>{m.name}</Text>
            <Text style={s.sub}>{formatHDate(hdateOf(m))}</Text>
          </TouchableOpacity>
        ))}
        {list.length === 0 && <Text style={s.empty}>עדיין לא נוספו אזכרות.</Text>}
      </ScrollView>

      <BottomSheetModal visible={!!form} onClose={() => setForm(null)} avoidKeyboard maxHeight="90%"
        title={form?.id ? 'עריכת אזכרה' : 'הוספת אזכרה'}>
        {form && (
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
            <TextInput style={s.input} value={form.name} onChangeText={(name) => change({ name })} maxLength={80}
              placeholder="שם הנפטר/ת" placeholderTextColor={Colors.textMuted} />
            <View style={s.row}>
              {GENDERS.map(([value, label]) => (
                <TouchableOpacity key={value} style={[s.chip, form.gender === value && s.chipOn]}
                  onPress={() => change({ gender: value })} accessibilityRole="button"
                  accessibilityState={{ selected: form.gender === value }}>
                  <Text style={[s.chipTxt, form.gender === value && s.chipTxtOn]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={s.sub}>תאריך הפטירה העברי. פטירה אחרי השקיעה שייכת ליום העברי שאחרי.</Text>
            <Dropdown placeholder="יום" searchable={false} value={form.day ? hebrewDayLabel(form.day) : undefined}
              options={days.map(hebrewDayLabel)}
              onSelect={(label) => change({ day: days.find((d) => hebrewDayLabel(d) === label) ?? 0 })} />
            <Dropdown placeholder="חודש" searchable={false}
              value={form.month ? monthName(form.year || 5784, form.month) : undefined}
              options={months.map((m) => m.name)}
              onSelect={(label) => change({ month: months.find((m) => m.name === label)?.value ?? 0 })} />
            <Dropdown placeholder="שנה" value={form.year ? hebrewYearLabel(form.year) : undefined}
              options={years.map(hebrewYearLabel)}
              onSelect={(label) => change({ year: years.find((y) => hebrewYearLabel(y) === label) ?? 0 })} />
            {busy ? <ActivityIndicator color={Colors.primary} /> : (
              <TouchableOpacity style={[s.button, !ready && s.off]} onPress={save} disabled={!ready}>
                <Text style={s.buttonTxt}>שמירה</Text>
              </TouchableOpacity>
            )}
            {!!form.id && (
              <TouchableOpacity onPress={() => remove(form.id!, form.name)}>
                <Text style={s.danger}>מחיקה</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        )}
      </BottomSheetModal>
    </>
  );
}

const s = StyleSheet.create({
  body:      { padding: Spacing.md, gap: Spacing.sm },
  button:    { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
  off:       { opacity: 0.4 },
  buttonTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  card:      { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, gap: 4 },
  name:      { fontSize: 15, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  sub:       { fontSize: 13, color: Colors.textSecondary, textAlign: 'left' },
  empty:     { textAlign: 'center', color: Colors.textSecondary, padding: Spacing.lg },
  sheet:     { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  input:     { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text, textAlign: 'right', backgroundColor: Colors.cardBackground },
  row:       { flexDirection: 'row', gap: Spacing.sm },
  chip:      { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md },
  chipOn:    { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt:   { fontSize: 14, color: Colors.textSecondary },
  chipTxtOn: { color: '#fff', fontWeight: '700' },
  danger:    { color: Colors.danger, textAlign: 'center', paddingVertical: 8, fontWeight: '700' },
});
