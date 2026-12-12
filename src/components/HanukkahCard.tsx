import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { hanukkahHeadline, hanukkahShabbatNote } from '../utils/hanukkah';
import { useHanukkahStatus } from '../hooks/useHanukkahStatus';
import { Colors, Spacing, Radius, Shadow } from '../utils/theme';
import { fwdIcon } from '../i18n';
import { tr } from '../i18n/tr';
import { hanukkahIcon } from '../utils/moduleIcons';

/**
 * The way into the Hanukkah page: from a week before the first candle until the
 * festival ends. Renders nothing the rest of the year.
 */
export default function HanukkahCard({ now }: { now: Date }) {
  const navigation = useNavigation<any>();
  const status = useHanukkahStatus(now);
  if (!status) return null;
  const shabbatNote = hanukkahShabbatNote(now, status);

  return (
    <TouchableOpacity style={st.card} onPress={() => navigation.navigate('Hanukkah')} activeOpacity={0.85}>
      <View style={st.left}><Image source={hanukkahIcon(status.tonight ?? (status.daysToFirst === 0 ? 8 : null))} style={st.icon} resizeMode="contain" /></View>
      <View style={st.body}>
        <Text style={st.heading}>{tr("חנוכה")}</Text>
        <Text style={st.headline}>{hanukkahHeadline(status)}</Text>
        {!!shabbatNote && <Text style={st.note}>{shabbatNote}</Text>}
        <Text style={st.hint}>{tr("סדר ההדלקה, תפילות ומנהגים")}</Text>
      </View>
      <Ionicons name={fwdIcon()} size={18} color={Colors.gold} style={{ marginEnd: 12 }} />
    </TouchableOpacity>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.gold + '50',
    ...Shadow.card,
  },
  left:     { width: 68, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.gold + '18' },
  icon:     { width: 60, height: 60 },
  body:     { flex: 1, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center' },
  heading:  { fontSize: 13, color: Colors.textSecondary, fontWeight: '700', marginBottom: 6 },
  headline: { fontSize: 19, color: Colors.goldDeep, fontWeight: '800', textAlign: 'center' },
  note:     { fontSize: 12.5, color: Colors.textSecondary, marginTop: 6, textAlign: 'center' },
  hint:     { fontSize: 12, color: Colors.textMuted, fontWeight: '600', marginTop: 8 },
});
