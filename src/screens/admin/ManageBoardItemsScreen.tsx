/** The celebrations and dedications the shul's wall screen shows; the console edits the same list. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import BottomSheetModal from '../../components/BottomSheetModal';
import { AppAlert as Alert } from '../../components/AppAlert';
import { deleteBoardItem, saveBoardItem, watchBoardItems } from '../../services/community';
import { BoardItem } from '../../types';
import { toDateKey } from '../../utils/charges';
import { Colors, Radius, Spacing } from '../../utils/theme';

type Kind = BoardItem['kind'];
type Form = Omit<BoardItem, 'id'> & { id: string | null };

const KINDS: Record<Kind, { tab: string; add: string; edit: string; titles: string[]; text: string }> = {
  simcha: {
    tab: 'שמחות', add: 'הוספת שמחה', edit: 'עריכת שמחה',
    titles: ['מזל טוב', 'שבת חתן', 'ברית מילה', 'בר מצווה', 'בת מצווה', 'אירוסין', 'נישואין'],
    text: 'על מה ולמי (למשפחת כהן להולדת הבן)',
  },
  dedication: {
    tab: 'הקדשות', add: 'הוספת הקדשה', edit: 'עריכת הקדשה',
    titles: ['לעילוי נשמת', 'לרפואת', 'להצלחת', 'לזכות', 'להכרת הטוב', 'נתרם על ידי'],
    text: 'שם או נוסח ההקדשה',
  },
};
const WHILE: [string, number | null][] = [['שבוע', 7], ['שבועיים', 14], ['חודש', 30], ['ללא הגבלה', null]];

const inDays = (n: number) => toDateKey(new Date(Date.now() + n * 86400000));
const shownDate = (key: string) => key.split('-').reverse().join('.');
const ended = (item: BoardItem) => !!item.until && item.until < toDateKey(new Date());

export default function ManageBoardItemsScreen() {
  const { synagogueId } = useRoute<any>().params;
  const [list, setList] = useState<BoardItem[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [kind, setKind] = useState<Kind>('simcha');
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => watchBoardItems(synagogueId, setList, () => setDenied(true)), [synagogueId]);

  if (denied) return <Text style={s.empty}>טעינת הרשימה נכשלה.</Text>;
  if (!list) return <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />;

  const failed = () => Alert.alert('שגיאה', 'הפעולה נכשלה. נסו שוב.');
  const change = (next: Partial<Form>) => setForm({ ...form!, ...next });
  const ready = !!form?.title.trim() && !!form.text.trim();
  // Those still on the screen come first.
  const shown = list.filter((i) => i.kind === kind).sort((a, b) => Number(ended(a)) - Number(ended(b)));
  const words = KINDS[form?.kind ?? kind];

  async function save() {
    if (!ready || busy) return;
    setBusy(true);
    const { id, title, text, by, until } = form!;
    try {
      await saveBoardItem(synagogueId, id, { kind: form!.kind, title: title.trim(), text: text.trim(), by: by.trim(), until });
      setForm(null);
    } catch { failed(); } finally { setBusy(false); }
  }

  function remove(item: Form) {
    Alert.alert('מחיקה', `למחוק את "${item.title} ${item.text}"?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחיקה', style: 'destructive', onPress: () => { deleteBoardItem(synagogueId, item.id!).then(() => setForm(null)).catch(failed); } },
    ]);
  }

  const chip = (key: string, label: string, on: boolean, onPress: () => void) => (
    <TouchableOpacity key={key} style={[s.chip, on && s.chipOn]} onPress={onPress}
      accessibilityRole="button" accessibilityState={{ selected: on }}>
      <Text style={[s.chipTxt, on && s.chipTxtOn]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.row}>
          {(Object.keys(KINDS) as Kind[]).map((k) => chip(k, KINDS[k].tab, kind === k, () => setKind(k)))}
        </View>
        <TouchableOpacity style={s.button}
          onPress={() => setForm({ id: null, kind, title: KINDS[kind].titles[0], text: '', by: '', until: '' })}>
          <Text style={s.buttonTxt}>+ {KINDS[kind].add}</Text>
        </TouchableOpacity>
        <Text style={s.sub}>מוצג במסך בית הכנסת. הרשימה פתוחה לקריאה לכל, כמו לוח על הקיר.</Text>
        {shown.map((i) => (
          <TouchableOpacity key={i.id} style={[s.card, ended(i) && s.off]} onPress={() => setForm({ ...i, by: i.by ?? '', until: i.until ?? '' })}>
            <Text style={s.name}>{i.title} {i.text}</Text>
            <Text style={s.sub}>
              {[i.by && `מקדיש/ה: ${i.by}`, !i.until ? 'ללא הגבלה' : ended(i) ? 'הסתיים, לא מוצג' : `עד ${shownDate(i.until)}`].filter(Boolean).join(' · ')}
            </Text>
          </TouchableOpacity>
        ))}
        {shown.length === 0 && <Text style={s.empty}>עדיין אין כאן {KINDS[kind].tab}.</Text>}
      </ScrollView>

      <BottomSheetModal visible={!!form} onClose={() => setForm(null)} avoidKeyboard maxHeight="90%"
        title={form?.id ? words.edit : words.add}>
        {form && (
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
            <View style={s.row}>{words.titles.map((t) => chip(t, t, form.title === t, () => change({ title: t })))}</View>
            <TextInput style={s.input} value={form.title} onChangeText={(title) => change({ title })} maxLength={40}
              placeholder="כותרת" placeholderTextColor={Colors.textMuted} />
            <TextInput style={s.input} value={form.text} onChangeText={(text) => change({ text })} maxLength={160}
              placeholder={words.text} placeholderTextColor={Colors.textMuted} />
            {form.kind === 'dedication' && (
              <TextInput style={s.input} value={form.by} onChangeText={(by) => change({ by })} maxLength={80}
                placeholder="מקדיש/ה (לא חובה)" placeholderTextColor={Colors.textMuted} />
            )}
            <Text style={s.sub}>להציג עד{form.until ? `: ${shownDate(form.until)}` : ''}</Text>
            <View style={s.row}>
              {WHILE.map(([label, days]) => {
                const until = days === null ? '' : inDays(days);
                return chip(label, label, form.until === until, () => change({ until }));
              })}
            </View>
            {busy ? <ActivityIndicator color={Colors.primary} /> : (
              <TouchableOpacity style={[s.button, !ready && s.off]} onPress={save} disabled={!ready}>
                <Text style={s.buttonTxt}>שמירה</Text>
              </TouchableOpacity>
            )}
            {!!form.id && (
              <TouchableOpacity onPress={() => remove(form)}>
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
  row:       { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  button:    { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
  off:       { opacity: 0.4 },
  buttonTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  chip:      { flexGrow: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md },
  chipOn:    { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt:   { fontSize: 14, color: Colors.textSecondary },
  chipTxtOn: { color: '#fff', fontWeight: '700' },
  card:      { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, gap: 4 },
  name:      { fontSize: 15, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  sub:       { fontSize: 13, color: Colors.textSecondary, textAlign: 'left' },
  empty:     { textAlign: 'center', color: Colors.textSecondary, padding: Spacing.lg },
  sheet:     { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  input:     { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text, textAlign: 'right', backgroundColor: Colors.cardBackground },
  danger:    { color: Colors.danger, textAlign: 'center', paddingVertical: 8, fontWeight: '700' },
});
