/** What the shul spends: provider salaries, kiddush, shopping and the rest. No money moves here. */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useRoute } from '@react-navigation/native';
import BottomSheetModal from '../../components/BottomSheetModal';
import { AppAlert as Alert } from '../../components/AppAlert';
import { useAuth } from '../../context/AuthContext';
import {
  EXPENSE_CATEGORIES, PROVIDER_ROLES, addExpense, deleteExpense, deleteProvider, saveProvider,
  setExpenseReimbursed, watchExpenses, watchProviders,
} from '../../services/community';
import { Expense, ExpenseCategory, PaidMethod, Provider, ProviderRole } from '../../types';
import { PAID_METHODS, chargeDate, shekels, toDateKey } from '../../utils/charges';
import { Colors, Radius, Spacing } from '../../utils/theme';

type Editing = { id: string | null; name: string; role: ProviderRole; phone: string; monthly: string };
/** `to` set = a payment to a listed provider; otherwise a general expense. */
type Paying = {
  to: Provider | null; category: ExpenseCategory; payee: string; amount: string; date: Date;
  method: PaidMethod | null; note: string; paidBy: string;
};
const GENERAL = (Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[]).filter((c) => c !== 'provider');
const toAgorot = (text: string) => Math.round(Number(text.replace(',', '.')) * 100);
const sum = (list: Expense[]) => list.reduce((t, p) => t + p.amountAgorot, 0);

export default function ManageExpensesScreen() {
  const { synagogueId } = useRoute<any>().params;
  const { firebaseUser } = useAuth();
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [denied, setDenied] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [paying, setPaying] = useState<Paying | null>(null);
  const [pickingDate, setPickingDate] = useState(false);

  useEffect(() => watchProviders(synagogueId, setProviders, () => setDenied(true)), [synagogueId]);
  useEffect(() => watchExpenses(synagogueId, setExpenses, () => setDenied(true)), [synagogueId]);

  if (denied) return <Text style={s.empty}>אין לחשבון הזה הרשאה לנהל את הקהילה.</Text>;
  if (!providers) return <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />;

  const failed = () => Alert.alert('שגיאה', 'הפעולה נכשלה. נסו שוב.');
  const month = toDateKey(new Date()).slice(0, 7);
  const thisMonth = expenses.filter((p) => p.date.startsWith(month));
  const thisYear = expenses.filter((p) => p.date.startsWith(month.slice(0, 4)));
  const owed = expenses.filter((p) => p.paidBy && !p.reimbursed);
  const byCategory = (Object.keys(EXPENSE_CATEGORIES) as ExpenseCategory[])
    .map((c) => ({ c, total: sum(thisMonth.filter((p) => p.category === c)) }))
    .filter((x) => x.total);

  const monthly = editing?.monthly.trim() ? toAgorot(editing.monthly) : 0;
  const editOk = !!editing?.name.trim() && monthly >= 0 && monthly <= 10000000;
  const amount = paying ? toAgorot(paying.amount) : 0;
  const payOk = !!paying?.payee.trim() && !!paying.method && amount > 0 && amount <= 10000000;

  // The writes are not awaited: offline they apply at once and reach the server
  // later, so the sheet must not wait for that.
  function save() {
    if (!editing || !editOk) return;
    saveProvider(synagogueId, editing.id, {
      name: editing.name.trim(), role: editing.role, phone: editing.phone.trim(), monthlyAgorot: monthly,
    }).catch(failed);
    setEditing(null);
  }

  function pay() {
    if (!paying || !payOk) return;
    addExpense(synagogueId, firebaseUser!.uid, {
      category: paying.category, payee: paying.payee.trim(), providerId: paying.to?.id ?? '', amountAgorot: amount,
      date: toDateKey(paying.date), method: paying.method!, note: paying.note.trim(),
      paidBy: paying.paidBy.trim(), reimbursed: false,
    }).catch(failed);
    setPaying(null);
  }

  function startExpense(to: Provider | null) {
    // For a provider, offer what is left of the agreed monthly sum.
    const left = to ? to.monthlyAgorot - sum(thisMonth.filter((x) => x.providerId === to.id)) : 0;
    setPickingDate(false);
    setPaying({
      to, category: to ? 'provider' : 'kiddush', payee: to?.name ?? '', amount: left > 0 ? String(left / 100) : '',
      date: new Date(), method: null, note: '', paidBy: '',
    });
  }

  function removeProvider(id: string, name: string) {
    Alert.alert('מחיקת נותן שירות', `למחוק את ${name}? התשלומים שנרשמו יישארו בהיסטוריה.`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחיקה', style: 'destructive', onPress: () => { deleteProvider(synagogueId, id).catch(failed); setEditing(null); } },
    ]);
  }

  function removeExpense(p: Expense) {
    Alert.alert('מחיקת הוצאה', `למחוק את הרישום של ${shekels(p.amountAgorot)} (${p.payee})?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחיקה', style: 'destructive', onPress: () => { deleteExpense(synagogueId, p.id).catch(failed); } },
    ]);
  }

  const row = (p: Expense) => (
    <View key={p.id} style={s.card}>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{p.payee} · {shekels(p.amountAgorot)}</Text>
          <Text style={s.sub}>
            {[chargeDate(p.date), EXPENSE_CATEGORIES[p.category], PAID_METHODS[p.method], p.note].filter(Boolean).join(' · ')}
          </Text>
          {!!p.paidBy && <Text style={s.sub}>שולם על ידי {p.paidBy} · {p.reimbursed ? 'הוחזר' : 'ממתין להחזר'}</Text>}
        </View>
        <TouchableOpacity onPress={() => removeExpense(p)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="trash-outline" size={18} color={Colors.textMuted} />
        </TouchableOpacity>
      </View>
      {!!p.paidBy && (
        <TouchableOpacity onPress={() => { setExpenseReimbursed(synagogueId, p.id, !p.reimbursed).catch(failed); }}>
          <Text style={s.link}>{p.reimbursed ? 'ביטול סימון ההחזר' : 'סימון שהוחזר'}</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const chip = (label: string, on: boolean, onPress: () => void) => (
    <TouchableOpacity key={label} style={[s.chip, on && s.chipOn]} onPress={onPress}>
      <Text style={[s.chipTxt, on && s.chipTxtOn]}>{label}</Text>
    </TouchableOpacity>
  );
  const input = (value: string, onChangeText: (v: string) => void, placeholder: string, extra: object = {}) => (
    <TextInput style={s.input} value={value} onChangeText={onChangeText} placeholder={placeholder}
      placeholderTextColor={Colors.textMuted} {...extra} />
  );

  return (
    <>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.totalCard}>
          <Text style={s.sub}>הוצאות החודש</Text>
          <Text style={s.total}>{shekels(sum(thisMonth))}</Text>
          <Text style={s.sub}>מתחילת השנה: {shekels(sum(thisYear))}</Text>
          {byCategory.map(({ c, total }) => (
            <Text key={c} style={s.sub}>{EXPENSE_CATEGORIES[c]}: {shekels(total)}</Text>
          ))}
        </View>
        <TouchableOpacity style={s.button} onPress={() => startExpense(null)}>
          <Text style={s.buttonTxt}>+ רישום הוצאה</Text>
        </TouchableOpacity>

        {owed.length > 0 && <Text style={s.heading}>ממתין להחזר: {shekels(sum(owed))}</Text>}
        {owed.map(row)}

        <View style={s.headingRow}>
          <Text style={s.heading}>נותני שירות</Text>
          <TouchableOpacity onPress={() => setEditing({ id: null, name: '', role: 'rav', phone: '', monthly: '' })}>
            <Text style={s.link}>+ הוספה</Text>
          </TouchableOpacity>
        </View>

        {providers.map((p) => {
          const paid = sum(thisMonth.filter((x) => x.providerId === p.id));
          return (
            <View key={p.id} style={s.card}>
              <View style={s.row}>
                <TouchableOpacity style={{ flex: 1 }} onPress={() => setEditing({
                  id: p.id, name: p.name, role: p.role, phone: p.phone,
                  monthly: p.monthlyAgorot ? String(p.monthlyAgorot / 100) : '',
                })}>
                  <Text style={s.name}>{p.name}</Text>
                  <Text style={s.sub}>
                    {PROVIDER_ROLES[p.role]} · החודש {shekels(paid)}{p.monthlyAgorot ? ` מתוך ${shekels(p.monthlyAgorot)}` : ''}
                  </Text>
                </TouchableOpacity>
                {!!p.phone && (
                  <TouchableOpacity onPress={() => Linking.openURL(`tel:${p.phone}`)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                    <Ionicons name="call-outline" size={20} color={Colors.primary} />
                  </TouchableOpacity>
                )}
                {chip('רישום תשלום', false, () => startExpense(p))}
              </View>
            </View>
          );
        })}
        {providers.length === 0 && <Text style={s.empty}>עדיין לא נוספו נותני שירות.</Text>}

        {expenses.length > 0 && <Text style={s.heading}>הוצאות אחרונות</Text>}
        {expenses.slice(0, 50).map(row)}
      </ScrollView>

      <BottomSheetModal visible={!!editing} onClose={() => setEditing(null)} avoidKeyboard maxHeight="90%"
        title={editing?.id ? 'פרטי נותן שירות' : 'הוספת נותן שירות'}>
        {editing && (
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
            {input(editing.name, (name) => setEditing({ ...editing, name }), 'שם', { maxLength: 60 })}
            <View style={s.chips}>
              {(Object.keys(PROVIDER_ROLES) as ProviderRole[]).map((r) =>
                chip(PROVIDER_ROLES[r], editing.role === r, () => setEditing({ ...editing, role: r })))}
            </View>
            {input(editing.phone, (phone) => setEditing({ ...editing, phone }), 'טלפון', { keyboardType: 'phone-pad', maxLength: 20 })}
            {input(editing.monthly, (m) => setEditing({ ...editing, monthly: m }), 'סכום חודשי קבוע ₪ (לא חובה)', { keyboardType: 'decimal-pad', maxLength: 8 })}
            <TouchableOpacity style={[s.button, !editOk && s.off]} onPress={save} disabled={!editOk}>
              <Text style={s.buttonTxt}>שמירה</Text>
            </TouchableOpacity>
            {!!editing.id && (
              <TouchableOpacity onPress={() => removeProvider(editing.id!, editing.name)}>
                <Text style={s.danger}>מחיקה</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        )}
      </BottomSheetModal>

      <BottomSheetModal visible={!!paying} onClose={() => setPaying(null)} avoidKeyboard maxHeight="90%"
        title={paying?.to ? `תשלום ל${paying.to.name}` : 'רישום הוצאה'}>
        {paying && (
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
            {!paying.to && (
              <>
                <View style={s.chips}>
                  {GENERAL.map((c) => chip(EXPENSE_CATEGORIES[c], paying.category === c, () => setPaying({ ...paying, category: c })))}
                </View>
                {input(paying.payee, (payee) => setPaying({ ...paying, payee }), 'על מה (למשל: סופר, קידוש שבת ויגש)', { maxLength: 100 })}
              </>
            )}
            {input(paying.amount, (a) => setPaying({ ...paying, amount: a }), 'סכום ₪', { keyboardType: 'decimal-pad', maxLength: 8 })}
            <View style={s.chips}>
              {(Object.keys(PAID_METHODS) as PaidMethod[]).map((m) =>
                chip(PAID_METHODS[m], paying.method === m, () => setPaying({ ...paying, method: m })))}
            </View>
            <TouchableOpacity style={s.input} onPress={() => setPickingDate(true)}>
              <Text style={s.name}>תאריך: {chargeDate(toDateKey(paying.date))}</Text>
            </TouchableOpacity>
            {pickingDate && (
              <DateTimePicker value={paying.date} mode="date" maximumDate={new Date()}
                onChange={(_, date) => { setPickingDate(false); if (date) setPaying({ ...paying, date }); }} />
            )}
            {input(paying.note, (note) => setPaying({ ...paying, note }), 'הערה', { maxLength: 200 })}
            {input(paying.paidBy, (paidBy) => setPaying({ ...paying, paidBy }), 'שילם מכספו (שם, לא חובה)', { maxLength: 60 })}
            <Text style={s.sub}>רישום בלבד. הכסף לא עובר דרך האפליקציה.</Text>
            <TouchableOpacity style={[s.button, !payOk && s.off]} onPress={pay} disabled={!payOk}>
              <Text style={s.buttonTxt}>רישום</Text>
            </TouchableOpacity>
          </ScrollView>
        )}
      </BottomSheetModal>
    </>
  );
}

const s = StyleSheet.create({
  body:      { padding: Spacing.md, gap: Spacing.sm },
  totalCard: { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  total:     { fontSize: 30, fontWeight: '800', color: Colors.text },
  heading:   { fontSize: 16, fontWeight: '800', color: Colors.text, marginTop: Spacing.md, textAlign: 'left' },
  button:    { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
  off:       { opacity: 0.4 },
  link:      { color: Colors.primary, fontWeight: '700', fontSize: 14 },
  headingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  buttonTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  card:      { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, gap: 4 },
  row:       { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  chips:     { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip:      { borderWidth: 1, borderColor: Colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn:    { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt:   { fontSize: 13, color: Colors.text },
  chipTxtOn: { color: '#fff', fontWeight: '700' },
  name:      { fontSize: 15, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  sub:       { fontSize: 13, color: Colors.textSecondary, textAlign: 'left' },
  empty:     { textAlign: 'center', color: Colors.textSecondary, padding: Spacing.lg },
  sheet:     { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  input:     { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text, textAlign: 'right', backgroundColor: Colors.cardBackground },
  danger:    { color: Colors.danger, textAlign: 'center', paddingVertical: 8, fontWeight: '700' },
});
