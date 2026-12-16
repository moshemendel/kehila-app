/** A member's own charges on their synagogue's page: pay, and say so. Also: say you paid or donated, unasked. */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { AppAlert as Alert } from './AppAlert';
import BottomSheetModal from './BottomSheetModal';
import PaymentSheet from './PaymentSheet';
import { reportOwnPayment, reportPaid, watchCharges } from '../services/community';
import { Charge, ChargeKind, Synagogue } from '../types';
import { CHARGE_KINDS, SELF_KINDS, chargeDate, chargesTotal, isOutstanding, shekels, toDateKey } from '../utils/charges';
import { kehilinkUrl } from '../utils/synagogueLinks';
import { Colors, Radius, Spacing } from '../utils/theme';
import { tr } from '../i18n/tr';

const toAgorot = (text: string) => Math.round(Number(text.replace(',', '.')) * 100);

export default function MyCharges({ syn, uid, name, color }: { syn: Synagogue; uid: string; name: string; color: string }) {
  const [charges, setCharges] = useState<Charge[]>([]);
  const [paying, setPaying] = useState<Charge | null>(null);
  /** Reporting a payment nobody charged: first what, then how it was paid. */
  const [step, setStep] = useState<'what' | 'how' | null>(null);
  const [kind, setKind] = useState<ChargeKind>('neder');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => watchCharges(syn.id, uid, setCharges), [syn.id, uid]);

  const mine = charges.filter(isOutstanding);
  const payUrl = kehilinkUrl(syn.kehilinkSlug);
  const agorot = toAgorot(amount);
  const amountOk = Number.isFinite(agorot) && agorot > 0 && agorot <= 5000000;
  const failed = () => Alert.alert(tr("שגיאה"), tr("הפעולה נכשלה. נסו שוב."));

  function openReport() {
    setKind('neder');
    setAmount('');
    setNote('');
    setStep('what');
  }

  return (
    <View style={s.box}>
      {mine.length > 0 && (
        <>
          <View style={s.row}>
            <Text style={[s.title, { flex: 1 }]}>{tr("החיובים שלי")}</Text>
            <Text style={s.total}>{shekels(chargesTotal(mine))}</Text>
          </View>
          {mine.map((c) => (
            <View key={c.id} style={s.row}>
              <Text style={[s.txt, { flex: 1 }]}>
                {[tr(CHARGE_KINDS[c.kind]), c.note, chargeDate(c.date)].filter(Boolean).join(' · ')}
              </Text>
              <Text style={s.txt}>{shekels(c.amountAgorot)}</Text>
              {c.status === 'reported'
                ? <Text style={s.waiting}>{tr("ממתין לאישור")}</Text>
                : <TouchableOpacity onPress={() => setPaying(c)} style={s.hit}><Text style={[s.action, { color }]}>{tr("שילמתי")}</Text></TouchableOpacity>}
            </View>
          ))}
        </>
      )}
      {!!payUrl && mine.length > 0 && (
        <TouchableOpacity style={[s.pay, { backgroundColor: color }]} onPress={() => WebBrowser.openBrowserAsync(payUrl)}>
          <Text style={s.payTxt}>{tr("לתשלום")}</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity style={[s.report, { borderColor: color }]} onPress={openReport}>
        <Text style={[s.reportTxt, { color }]}>{tr("דיווח על תשלום או תרומה")}</Text>
      </TouchableOpacity>

      <PaymentSheet visible={!!paying} onClose={() => setPaying(null)} title={tr("שילמתי")} action={tr("דיווח לגבאי")} translate={tr}
        onSubmit={(payment) => {
          reportPaid(syn.id, paying!.id, payment).catch(failed);
          setPaying(null);
        }} />

      <BottomSheetModal visible={step === 'what'} onClose={() => setStep(null)} title={tr("דיווח על תשלום או תרומה")} avoidKeyboard maxHeight="90%">
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
          <Text style={s.hint}>{tr("שילמתם או תרמתם לבית הכנסת? אפשר לדווח לגבאי, והוא יאשר שהתשלום התקבל.")}</Text>
          <View style={s.kinds}>
            {SELF_KINDS.map((k) => (
              <TouchableOpacity key={k} style={[s.kind, kind === k && { backgroundColor: color, borderColor: color }]} onPress={() => setKind(k)}>
                <Text style={[s.kindTxt, kind === k && { color: '#fff' }]}>{tr(CHARGE_KINDS[k])}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <TextInput style={s.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" maxLength={9}
            placeholder={tr("סכום בשקלים")} placeholderTextColor={Colors.textMuted} />
          <TextInput style={s.input} value={note} onChangeText={setNote} maxLength={100}
            placeholder={tr("על מה? (לא חובה)")} placeholderTextColor={Colors.textMuted} />
          <TouchableOpacity style={[s.go, { backgroundColor: color }, !amountOk && s.off]} disabled={!amountOk} onPress={() => setStep('how')}>
            <Text style={s.goTxt}>{tr("המשך")}</Text>
          </TouchableOpacity>
        </ScrollView>
      </BottomSheetModal>

      <PaymentSheet visible={step === 'how'} onClose={() => setStep(null)} title={tr("איך שילמתם?")} action={tr("דיווח לגבאי")} translate={tr}
        onSubmit={(payment) => {
          reportOwnPayment(syn.id, uid, name, { kind, amountAgorot: agorot, date: toDateKey(new Date()), note: note.trim() }, payment).catch(failed);
          setStep(null);
        }} />
    </View>
  );
}

const s = StyleSheet.create({
  box:     { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, padding: Spacing.sm, gap: Spacing.sm },
  row:     { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  title:   { fontSize: 14, fontWeight: '800', color: Colors.text, textAlign: 'left' },
  total:   { fontSize: 17, fontWeight: '800', color: Colors.text },
  txt:     { fontSize: 14, color: Colors.text, textAlign: 'left' },
  waiting: { fontSize: 12, color: Colors.textMuted },
  hit:     { paddingVertical: 6 },
  action:  { fontSize: 14, fontWeight: '700' },
  pay:     { borderRadius: Radius.md, paddingVertical: 10, alignItems: 'center' },
  payTxt:  { color: '#fff', fontWeight: '700', fontSize: 15 },
  report:  { borderWidth: 1.5, borderRadius: Radius.md, paddingVertical: 10, alignItems: 'center' },
  reportTxt: { fontWeight: '700', fontSize: 15 },
  sheet:   { paddingHorizontal: Spacing.lg, gap: Spacing.sm },
  hint:    { fontSize: 14, color: Colors.textMuted, textAlign: 'left' },
  kinds:   { flexDirection: 'row', gap: Spacing.sm },
  kind:    { flex: 1, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingVertical: 10, alignItems: 'center' },
  kindTxt: { fontSize: 14, fontWeight: '700', color: Colors.text },
  input:   { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: Colors.text, textAlign: 'right' },
  go:      { borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center' },
  off:     { opacity: 0.4 },
  goTxt:   { color: '#fff', fontWeight: '700', fontSize: 15 },
});
