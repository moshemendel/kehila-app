/** A member's own open charges on their synagogue's page: pay, and say so. */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { AppAlert as Alert } from './AppAlert';
import PaymentSheet from './PaymentSheet';
import { reportPaid, watchCharges } from '../services/community';
import { Charge, Synagogue } from '../types';
import { CHARGE_KINDS, chargeDate, chargesTotal, isOutstanding, shekels } from '../utils/charges';
import { kehilinkUrl } from '../utils/synagogueLinks';
import { Colors, Radius, Spacing } from '../utils/theme';
import { tr } from '../i18n/tr';

export default function MyCharges({ syn, uid, color }: { syn: Synagogue; uid: string; color: string }) {
  const [charges, setCharges] = useState<Charge[]>([]);
  const [paying, setPaying] = useState<Charge | null>(null);
  useEffect(() => watchCharges(syn.id, uid, setCharges), [syn.id, uid]);

  const mine = charges.filter(isOutstanding);
  if (mine.length === 0) return null;
  const payUrl = kehilinkUrl(syn.kehilinkSlug);

  return (
    <View style={s.box}>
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
      {!!payUrl && (
        <TouchableOpacity style={[s.pay, { backgroundColor: color }]} onPress={() => WebBrowser.openBrowserAsync(payUrl)}>
          <Text style={s.payTxt}>{tr("לתשלום")}</Text>
        </TouchableOpacity>
      )}
      <PaymentSheet visible={!!paying} onClose={() => setPaying(null)} title={tr("שילמתי")} action={tr("דיווח לגבאי")} translate={tr}
        onSubmit={(payment) => {
          reportPaid(syn.id, paying!.id, payment).catch(() => Alert.alert(tr("שגיאה"), tr("הפעולה נכשלה. נסו שוב.")));
          setPaying(null);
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
});
