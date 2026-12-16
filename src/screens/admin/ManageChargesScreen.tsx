/** Aliyot, nedarim and dues: record them, mark what was paid, remind who owes. */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRoute } from '@react-navigation/native';
import BottomSheetModal from '../../components/BottomSheetModal';
import { AppAlert as Alert } from '../../components/AppAlert';
import PaymentSheet from '../../components/PaymentSheet';
import Dropdown from '../../components/Dropdown';
import { useAuth } from '../../context/AuthContext';
import {
  addCharge, addManualMember, sendPaymentReminder, setChargeStatus, deleteCharge, editPaidCharge, watchCharges, watchMembers,
} from '../../services/community';
import { Charge, ChargeKind, CommunityMember, PaidMethod } from '../../types';
import {
  CHARGE_KINDS, PAID_METHODS, chargeDate, chargesTotal, isOutstanding, isSelfReported, lastShabbat, nameTaken, parashaLabel, shabbatOf, shekels, toDateKey,
} from '../../utils/charges';
import { Colors, Radius, Spacing } from '../../utils/theme';

/** From Shabbat to Tuesday what is being written down is usually from Shabbat. */
const shabbatByDefault = () => [6, 0, 1, 2].includes(new Date().getDay());

type Filters = { method: PaidMethod | null; kind: ChargeKind | null; parasha: string | null; days: number | null; min: string; max: string; sort: Sort };
type Sort = 'sum' | 'name' | 'date';
const NO_FILTERS: Filters = { method: null, kind: null, parasha: null, days: null, min: '', max: '', sort: 'sum' };
const PERIODS = [[null, 'הכל'], [7, 'שבוע'], [30, '30 יום'], [365, 'שנה']] as const;
const SORTS: [Sort, string][] = [['sum', 'לפי סכום'], ['name', 'לפי שם'], ['date', 'לפי תאריך']];
const toAgorot = (text: string) => Math.round(Number(text.replace(',', '.')) * 100);

export default function ManageChargesScreen() {
  const { synagogueId } = useRoute<any>().params;
  const { firebaseUser } = useAuth();
  const [members, setMembers] = useState<CommunityMember[] | null>(null);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [denied, setDenied] = useState(false);
  const [showPaid, setShowPaid] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<CommunityMember | null>(null);
  // A new member: under the typed name, or, when that name is taken, the taken
  // name plus something that tells the two apart.
  const [creating, setCreating] = useState<{ base: string; suffix: string } | null>(null);
  const [reason, setReason] = useState('');
  const [onShabbat, setOnShabbat] = useState(shabbatByDefault);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [filtering, setFiltering] = useState(false);
  const [confirming, setConfirming] = useState<Charge | null>(null);
  const [editing, setEditing] = useState<Charge | null>(null);
  const [kind, setKind] = useState<ChargeKind>('aliyah');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState('');

  useEffect(() => watchMembers(synagogueId, setMembers, () => setDenied(true)), [synagogueId]);
  useEffect(() => watchCharges(synagogueId, null, setCharges), [synagogueId]);

  const active = useMemo(() => (members ?? []).filter((m) => m.status === 'active'), [members]);

  /** The open or paid charges, as narrowed by the search and the filters. */
  const shown = useMemo(() => {
    const q = search.trim();
    const from = filters.days === null ? '' : toDateKey(new Date(Date.now() - filters.days * 86400000));
    const min = filters.min ? toAgorot(filters.min) : 0;
    const max = filters.max ? toAgorot(filters.max) : Infinity;
    return charges.filter((c) => (showPaid ? c.status === 'paid' : isOutstanding(c))
      && (!q || c.memberName.includes(q) || c.note.includes(q) || !!c.paidNote?.includes(q))
      && (!filters.method || c.paidMethod === filters.method)
      && (!filters.kind || c.kind === filters.kind)
      && (!filters.parasha || shabbatOf(c.date) === filters.parasha)
      && c.date >= from && c.amountAgorot >= min && c.amountAgorot <= max);
  }, [charges, showPaid, search, filters]);

  const filterCount = [filters.method, filters.kind, filters.parasha, filters.days, filters.min, filters.max].filter(Boolean).length;
  const narrowed = filterCount > 0 || !!search.trim();

  /** The weeks that have charges, newest first. */
  const weeks = useMemo(() => [...new Set(charges.map((c) => shabbatOf(c.date)))].sort().reverse().slice(0, 12), [charges]);

  /** One row per member who has a charge in the current view. */
  const rows = useMemo(() => {
    const by = new Map<string, Charge[]>();
    shown.forEach((c) => by.set(c.memberId, [...(by.get(c.memberId) ?? []), c]));
    const latest = (list: Charge[]) => list.reduce((d, c) => (c.date > d ? c.date : d), '');
    return [...by.entries()]
      .map(([id, list]) => ({ id, list, name: list[0].memberName, total: chargesTotal(list) }))
      .sort((a, b) => (filters.sort === 'name' ? a.name.localeCompare(b.name, 'he')
        : filters.sort === 'date' ? latest(b.list).localeCompare(latest(a.list)) : b.total - a.total));
  }, [shown, filters.sort]);

  /** Members with the app who have something open: the ones a reminder can reach. */
  const remindable = useMemo(() => {
    const owing = new Set(charges.filter((c) => c.status === 'open').map((c) => c.memberId));
    return active.filter((m) => m.uid && owing.has(m.id)).map((m) => m.id);
  }, [charges, active]);

  if (denied) return <Text style={s.empty}>אין לחשבון הזה הרשאה לנהל את הקהילה.</Text>;
  if (!members) return <ActivityIndicator style={{ marginTop: 40 }} color={Colors.primary} />;

  const failed = () => Alert.alert('שגיאה', 'הפעולה נכשלה. נסו שוב.');
  const agorot = toAgorot(amount);
  const typed = name.trim();
  const listed = active.filter((m) => m.displayName.includes(typed));
  const newName = creating
    ? (creating.base && `${creating.base} ${creating.suffix.trim()}`.trim()).slice(0, 60)
    : '';
  const newNameOk = !!creating && !nameTaken(members, newName);
  const ready = (!!picked || newNameOk) && agorot > 0 && agorot <= 10000000 && (kind !== 'other' || !!reason.trim());

  function clearForm() {
    setName(''); setPicked(null); setCreating(null); setAmount(''); setNote(''); setReason('');
  }

  function startAdding() {
    clearForm(); setSaved(''); setOnShabbat(shabbatByDefault()); setAdding(true);
  }

  function createMember() {
    if (!nameTaken(members!, typed)) { setCreating({ base: typed, suffix: '' }); return; }
    Alert.alert('שם קיים', `כבר יש מתפלל בשם ${typed}. ליצור מתפלל נוסף?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'ליצור חדש', onPress: () => setCreating({ base: typed, suffix: '' }) },
    ]);
  }

  async function save(another: boolean) {
    if (!ready || busy) return;
    setBusy(true);
    try {
      let to = picked;
      if (!to) {
        const ref = await addManualMember(synagogueId, newName, '', []);
        to = { id: ref.id, uid: null, displayName: newName, phone: '', status: 'active', source: 'manual', groups: [] };
      }
      const text = [kind === 'other' ? reason.trim() : '', note.trim()].filter(Boolean).join(' · ').slice(0, 200);
      await addCharge(synagogueId, firebaseUser!.uid, to,
        { kind, amountAgorot: agorot, date: onShabbat ? lastShabbat() : toDateKey(new Date()), note: text });
      if (another) {
        setSaved(`נשמר: ${to.displayName}, ${shekels(agorot)}`);
        clearForm();
      } else {
        setAdding(false);
      }
    } catch { failed(); } finally { setBusy(false); }
  }

  async function remind(ids: string[]) {
    setBusy(true);
    try {
      const res = await sendPaymentReminder(synagogueId, ids);
      Alert.alert('נשלח', `תזכורת נשלחה ל-${res.recipients} מתפללים. הסכום לא מופיע בהתראה.`);
    } catch (e: any) {
      // The function words its refusals for the gabbai (Shabbat, already reminded…).
      Alert.alert('התזכורת לא נשלחה', e?.message ?? 'נסו שוב.');
    } finally { setBusy(false); }
  }

  function cancel(c: Charge) {
    Alert.alert('ביטול חיוב', `לבטל את החיוב של ${c.memberName} על ${shekels(c.amountAgorot)}?`, [
      { text: 'לא', style: 'cancel' },
      { text: 'ביטול החיוב', style: 'destructive', onPress: () => { setChargeStatus(synagogueId, c.id, 'cancelled').catch(failed); } },
    ]);
  }

  function remove(c: Charge) {
    Alert.alert('מחיקת חיוב', `למחוק את החיוב ששולם של ${c.memberName} על ${shekels(c.amountAgorot)}? אי אפשר לשחזר.`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'מחיקה', style: 'destructive', onPress: () => { deleteCharge(synagogueId, c.id).catch(failed); } },
    ]);
  }

  const chip = (label: string, on: boolean, onPress: () => void) => (
    <TouchableOpacity key={label} style={[s.chip, on && s.chipOn]} onPress={onPress}>
      <Text style={[s.chipTxt, on && s.chipTxtOn]}>{label}</Text>
    </TouchableOpacity>
  );
  const link = (label: string, onPress: () => void, color: string = Colors.primary) => (
    <TouchableOpacity onPress={onPress} disabled={busy} style={s.linkHit}>
      <Text style={[s.link, { color }]}>{label}</Text>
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
          <Text style={s.sub}>{narrowed ? 'סה״כ בסינון' : showPaid ? 'סה״כ שולם' : 'סה״כ פתוח'}</Text>
          <Text style={s.total}>{shekels(chargesTotal(shown))}</Text>
        </View>
        <TouchableOpacity style={s.button} onPress={startAdding}>
          <Text style={s.buttonTxt}>+ רישום עליה או נדר</Text>
        </TouchableOpacity>

        <View style={s.filters}>
          {chip('פתוחים', !showPaid, () => setShowPaid(false))}
          {chip('שולמו', showPaid, () => setShowPaid(true))}
          <View style={{ flex: 1 }} />
          {!showPaid && remindable.length > 0 && link(`תזכורת לכולם (${remindable.length})`, () => remind(remindable))}
        </View>
        <View style={s.row}>
          <View style={{ flex: 1 }}>{input(search, setSearch, 'חיפוש לפי שם, הערה או אסמכתא')}</View>
          {chip(filterCount ? `סינון (${filterCount})` : 'סינון', filterCount > 0, () => setFiltering(true))}
        </View>

        {rows.map((r) => (
          <View key={r.id} style={s.card}>
            <TouchableOpacity style={s.row} onPress={() => setOpen(open === r.id ? null : r.id)}>
              <Text style={[s.name, { flex: 1 }]}>{r.name}</Text>
              {r.list.some((c) => c.status === 'reported') && <Text style={s.badge}>דיווח ששילם</Text>}
              <Text style={s.amount}>{shekels(r.total)}</Text>
            </TouchableOpacity>

            {(open === r.id || r.list.some((c) => c.status === 'reported')) && r.list.map((c) => (
              <View key={c.id} style={s.charge}>
                <View style={s.row}>
                  <Text style={[s.chargeTxt, { flex: 1 }]}>
                    {[CHARGE_KINDS[c.kind], c.note, parashaLabel(c.date), chargeDate(c.date)].filter(Boolean).join(' · ')}
                  </Text>
                  <Text style={s.chargeTxt}>{shekels(c.amountAgorot)}</Text>
                </View>
                {(c.status === 'paid' || c.status === 'reported') && !!c.paidMethod && (
                  <Text style={s.sub}>
                    {[isSelfReported(c) ? 'דווח על ידי המתפלל' : '', PAID_METHODS[c.paidMethod], c.paidNote,
                      c.reportedAt ? `דווח ${c.reportedAt.toDate().toLocaleDateString('he-IL')}` : ''].filter(Boolean).join(' · ')}
                  </Text>
                )}
                <View style={s.actions}>
                  {c.status === 'paid'
                    ? link('עריכה', () => setEditing(c))
                    : link(c.status === 'reported' ? 'אישור תשלום' : 'סימון כשולם', () => setConfirming(c))}
                  {/* The member's own report was never a debt: not received means it is dropped, not turned into one. */}
                  {c.status === 'reported' && link('לא התקבל', () => { setChargeStatus(synagogueId, c.id, isSelfReported(c) ? 'cancelled' : 'open').catch(failed); })}
                  {c.status !== 'paid' && !(c.status === 'reported' && isSelfReported(c)) && link('ביטול חיוב', () => cancel(c), Colors.danger)}
                  {/* Kept away from the other action: this one cannot be undone. */}
                  {c.status === 'paid' && <View style={{ flex: 1 }} />}
                  {c.status === 'paid' && link('מחיקה', () => remove(c), Colors.danger)}
                </View>
              </View>
            ))}
            {open === r.id && !showPaid && remindable.includes(r.id) && link('שליחת תזכורת', () => remind([r.id]))}
          </View>
        ))}
        {rows.length === 0 && <Text style={s.empty}>{narrowed ? 'אין חיובים שמתאימים לסינון.' : showPaid ? 'עדיין לא סומן תשלום.' : 'אין חיובים פתוחים.'}</Text>}
      </ScrollView>

      <BottomSheetModal visible={adding} onClose={() => setAdding(false)} title="רישום חיוב" avoidKeyboard maxHeight="90%">
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
          {!!saved && <Text style={s.saved}>{saved}</Text>}
          {picked || creating ? (
            <View style={s.chosen}>
              <Text style={[s.name, { flex: 1 }]}>{picked ? picked.displayName : `חדש: ${newName}`}</Text>
              {link('החלפה', () => { setPicked(null); setCreating(null); })}
            </View>
          ) : (
            <>
              {input(name, setName, 'חיפוש מתפלל או שם חדש', { maxLength: 60 })}
              <ScrollView style={s.list} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {!!typed && (
                  <TouchableOpacity style={s.option} onPress={createMember}>
                    <Text style={[s.link, { color: Colors.primary }]}>+ מתפלל חדש: {typed}</Text>
                  </TouchableOpacity>
                )}
                {listed.map((m) => (
                  <TouchableOpacity key={m.id} style={s.option} onPress={() => setPicked(m)}>
                    <Text style={s.chargeTxt}>{m.displayName}</Text>
                  </TouchableOpacity>
                ))}
                {!typed && listed.length === 0 && <Text style={s.sub}>אין עדיין מתפללים. כתבו שם כדי להוסיף.</Text>}
              </ScrollView>
            </>
          )}
          {!!creating && nameTaken(members, creating.base) && (
            <>
              {input(creating.suffix, (suffix) => setCreating({ ...creating, suffix }), 'תוספת ייחודית לשם (למשל: נץ)', { maxLength: 20 })}
              {!newNameOk && <Text style={s.sub}>הוסיפו תוספת שתבדיל בין שני המתפללים.</Text>}
            </>
          )}
          <View style={s.filters}>
            {(Object.keys(CHARGE_KINDS) as ChargeKind[]).map((k) => chip(CHARGE_KINDS[k], kind === k, () => setKind(k)))}
          </View>
          {kind === 'other' && input(reason, setReason, 'סיבה', { maxLength: 80 })}
          <View style={s.row}>
            <View style={{ flex: 1 }}>{input(amount, setAmount, 'סכום ₪', { keyboardType: 'decimal-pad', maxLength: 8 })}</View>
            <View style={{ flex: 2 }}>{input(note, setNote, 'הערה', { maxLength: 110 })}</View>
          </View>
          <View style={s.filters}>
            {chip(`שבת ${parashaLabel(lastShabbat())}`, onShabbat, () => setOnShabbat(true))}
            {chip('היום', !onShabbat, () => setOnShabbat(false))}
          </View>
          {busy ? <ActivityIndicator color={Colors.primary} /> : (
            <>
              <TouchableOpacity style={[s.button, !ready && s.off]} onPress={() => save(true)} disabled={!ready}>
                <Text style={s.buttonTxt}>שמירה והבא</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.button, s.outline, !ready && s.off]} onPress={() => save(false)} disabled={!ready}>
                <Text style={[s.buttonTxt, { color: Colors.primary }]}>שמירה וסגירה</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </BottomSheetModal>

      <PaymentSheet visible={!!confirming} onClose={() => setConfirming(null)} title="אישור תשלום" action="סימון כשולם"
        initial={confirming?.status === 'reported' ? confirming : null}
        onSubmit={(payment) => {
          setChargeStatus(synagogueId, confirming!.id, 'paid', payment).catch(failed);
          setConfirming(null);
        }} />

      <PaymentSheet visible={!!editing} onClose={() => setEditing(null)} title="עריכת חיוב" action="שמירה"
        initial={editing} editNote
        onSubmit={(payment, note) => {
          editPaidCharge(synagogueId, editing!.id, payment, note).catch(failed);
          setEditing(null);
        }}
        secondary={{ label: 'לא שולם? החזרה לפתוחים', onPress: () => {
          setChargeStatus(synagogueId, editing!.id, 'open').catch(failed);
          setEditing(null);
        } }} />

      <BottomSheetModal visible={filtering} onClose={() => setFiltering(false)} title="סינון ומיון" avoidKeyboard maxHeight="90%">
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
          <Text style={s.label}>פרשה</Text>
          <View style={s.filters}>
            {chip('הכל', !filters.parasha, () => setFilters({ ...filters, parasha: null }))}
            {weeks.map((w) => chip(parashaLabel(w), filters.parasha === w, () => setFilters({ ...filters, parasha: w })))}
          </View>
          <Text style={s.label}>תקופה</Text>
          <View style={s.filters}>
            {PERIODS.map(([days, label]) => chip(label, filters.days === days, () => setFilters({ ...filters, days })))}
          </View>
          <Text style={s.label}>סוג</Text>
          <View style={s.filters}>
            {chip('הכל', !filters.kind, () => setFilters({ ...filters, kind: null }))}
            {(Object.keys(CHARGE_KINDS) as ChargeKind[]).map((k) => chip(CHARGE_KINDS[k], filters.kind === k, () => setFilters({ ...filters, kind: k })))}
          </View>
          <View style={[s.input, s.row, { minHeight: 44 }]}>
            <Text style={s.sub}>אמצעי תשלום:</Text>
            <View style={{ flex: 1 }}>
              <Dropdown plain searchable={false} placeholder="אמצעי תשלום" value={filters.method ? PAID_METHODS[filters.method] : 'הכל'}
                options={['הכל', ...Object.values(PAID_METHODS)]}
                onSelect={(label) => setFilters({ ...filters,
                  method: (Object.keys(PAID_METHODS) as PaidMethod[]).find((k) => PAID_METHODS[k] === label) ?? null })} />
            </View>
          </View>
          <Text style={s.label}>סכום</Text>
          <View style={s.row}>
            <View style={{ flex: 1 }}>{input(filters.min, (min) => setFilters({ ...filters, min }), 'מ-', { keyboardType: 'decimal-pad' })}</View>
            <View style={{ flex: 1 }}>{input(filters.max, (max) => setFilters({ ...filters, max }), 'עד', { keyboardType: 'decimal-pad' })}</View>
          </View>
          <Text style={s.label}>מיון</Text>
          <View style={s.filters}>
            {SORTS.map(([key, label]) => chip(label, filters.sort === key, () => setFilters({ ...filters, sort: key })))}
          </View>
          <TouchableOpacity style={s.button} onPress={() => setFiltering(false)}>
            <Text style={s.buttonTxt}>הצגה</Text>
          </TouchableOpacity>
          {link('ניקוי הסינון', () => { setFilters(NO_FILTERS); setSearch(''); })}
        </ScrollView>
      </BottomSheetModal>
    </>
  );
}

const s = StyleSheet.create({
  label:     { fontSize: 13, fontWeight: '700', color: Colors.textSecondary, textAlign: 'left' },
  chosen:    { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: Colors.primary, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 4 },
  list:      { maxHeight: 132 },
  option:    { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  body:      { padding: Spacing.md, gap: Spacing.sm },
  totalCard: { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  total:     { fontSize: 30, fontWeight: '800', color: Colors.text },
  sub:       { fontSize: 13, color: Colors.textSecondary },
  button:    { backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
  outline:   { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: Colors.primary },
  off:       { opacity: 0.4 },
  buttonTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
  filters:   { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  chip:      { borderWidth: 1, borderColor: Colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn:    { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTxt:   { fontSize: 13, color: Colors.text },
  chipTxtOn: { color: '#fff', fontWeight: '700' },
  card:      { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.sm },
  row:       { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name:      { fontSize: 15, fontWeight: '700', color: Colors.text, textAlign: 'left' },
  amount:    { fontSize: 17, fontWeight: '800', color: Colors.text },
  badge:     { fontSize: 11, fontWeight: '700', color: Colors.primary },
  charge:    { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm },
  chargeTxt: { fontSize: 14, color: Colors.text, textAlign: 'left' },
  actions:   { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  linkHit:   { paddingVertical: 6 },
  link:      { fontSize: 14, fontWeight: '700' },
  empty:     { textAlign: 'center', color: Colors.textSecondary, padding: Spacing.lg },
  sheet:     { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  saved:     { textAlign: 'center', color: Colors.primary, fontWeight: '700' },
  input:     { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text, textAlign: 'right', backgroundColor: Colors.cardBackground },
});
