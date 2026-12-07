import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Hall } from '../types';
import { hallStatusText } from '../services/halls';
import { Colors, Spacing, Radius, Shadow } from '../utils/theme';
import { tr } from '../i18n/tr';

/** "054-5241753" → "972545241753", the form wa.me wants. */
const waNumber = (phone: string) => phone.replace(/\D/g, '').replace(/^0/, '972');

export default function HallCard({ hall, title }: { hall: Hall; title?: string }) {
  const where = [
    hall.neighborhood,
    hall.address,
    hall.capacity ? tr('עד {{n}} מקומות', { n: hall.capacity }) : undefined,
  ].filter(Boolean).join(' · ');

  return (
    <View style={s.card}>
      <Text style={s.name}>{title ?? hall.name}</Text>
      {!!where && <Text style={s.sub}>{where}</Text>}
      {!!hall.contactName && <Text style={s.sub}>{tr('איש קשר: {{name}}', { name: hall.contactName })}</Text>}
      {!!hall.notes && <Text style={s.sub}>{hall.notes}</Text>}
      <View style={s.status}>
        <Ionicons name="information-circle-outline" size={14} color={Colors.gold} />
        <Text style={s.statusTxt}>{hallStatusText(hall)}</Text>
      </View>
      {!!hall.phone && (
        <View style={s.actions}>
          <TouchableOpacity style={s.btn} onPress={() => Linking.openURL(`tel:${hall.phone}`)}>
            <Ionicons name="call-outline" size={16} color={Colors.primary} />
            <Text style={s.btnTxt}>{tr('חייג')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.btn} onPress={() => Linking.openURL(`https://wa.me/${waNumber(hall.phone!)}`)}>
            <Ionicons name="logo-whatsapp" size={16} color={Colors.primary} />
            <Text style={s.btnTxt}>{tr('וואטסאפ')}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card:      { backgroundColor: Colors.cardBackground, borderRadius: Radius.md, padding: Spacing.md, ...Shadow.card },
  name:      { fontSize: 16, fontWeight: '800', color: Colors.text },
  sub:       { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  status:    { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.sm, backgroundColor: Colors.gold + '18', borderRadius: Radius.sm, paddingHorizontal: 10, paddingVertical: 6 },
  statusTxt: { fontSize: 12, fontWeight: '700', color: Colors.text, flexShrink: 1 },
  actions:   { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  btn:       { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1.5, borderColor: Colors.primary, borderRadius: Radius.full, paddingHorizontal: 16, paddingVertical: 7 },
  btnTxt:    { fontSize: 13, fontWeight: '700', color: Colors.primary },
});
