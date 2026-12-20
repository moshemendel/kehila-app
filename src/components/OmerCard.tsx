import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { SEASONAL_ICONS } from '../utils/moduleIcons';
import { Colors, Spacing, Radius, Shadow } from '../utils/theme';
import {
  omerCountTonight, omerCountLine, omerWeeksLine,
  loadOmerReminder, syncOmerReminders, OmerReminder, DEFAULT_OMER_TIME,
} from '../utils/omer';
import { fwdIcon } from '../i18n';
import { tr } from '../i18n/tr';

/**
 * Sefirat HaOmer, as a card of its own. Shown only on the evenings a count is
 * said, and says TONIGHT's count — the one a person is about to make. Tapping it
 * opens the Omer screen. Renders nothing the rest of the year.
 */
export default function OmerCard({ now }: { now: Date }) {
  const navigation = useNavigation<any>();
  const n = omerCountTonight(now);
  const [rem, setRem] = useState<OmerReminder>({ enabled: false, time: DEFAULT_OMER_TIME });

  // Read again on coming back, as the reminder is set on the Omer screen.
  useFocusEffect(useCallback(() => {
    if (n === null) return;
    let live = true;
    loadOmerReminder().then((r) => {
      if (!live) return;
      setRem(r);
      // Rolls the ten-night window forward each time the card is seen.
      if (r.enabled) syncOmerReminders(r);
    });
    return () => { live = false; };
  }, [n === null]));

  if (n === null) return null;

  const weeks = omerWeeksLine(n);

  return (
    <TouchableOpacity style={st.card} onPress={() => navigation.navigate('Omer')} activeOpacity={0.85}>
      <View style={st.left}><Image source={SEASONAL_ICONS.omer} style={st.icon} resizeMode="contain" /></View>
      <View style={st.body}>
        <Text style={st.heading}>{tr("ספירת העומר · הערב")}</Text>
        <Text style={st.count}>{omerCountLine(n)}</Text>
        {!!weeks && <Text style={st.weeks}>{weeks}</Text>}
        <View style={st.hintRow}>
          <Ionicons
            name={rem.enabled ? 'notifications' : 'notifications-outline'}
            size={13}
            color={rem.enabled ? Colors.gold : Colors.textMuted}
          />
          <Text style={st.hint}>
            {rem.enabled ? tr("תזכורת ב-{{time}} · נוסח הברכה", { time: rem.time }) : tr("נוסח הברכה ותזכורת")}
          </Text>
        </View>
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
  left:    { width: 68, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.gold + '18' },
  icon:    { width: 60, height: 60 },
  body:    { flex: 1, paddingVertical: 14, paddingHorizontal: 16, alignItems: 'center' },
  heading: { fontSize: 13, color: Colors.textSecondary, fontWeight: '700', marginBottom: 6 },
  count:   { fontSize: 20, color: Colors.goldDeep, fontWeight: '800', textAlign: 'center' },
  weeks:   { fontSize: 13, color: Colors.textSecondary, marginTop: 3, textAlign: 'center' },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10 },
  hint:    { fontSize: 12, color: Colors.textMuted, fontWeight: '600' },

});
