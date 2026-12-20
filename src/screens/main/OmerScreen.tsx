import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppAlert as Alert } from '../../components/AppAlert';
import ScreenHeader from '../../components/ScreenHeader';
import ReadingView from '../../components/ReadingView';
import PrayerLines from '../../components/PrayerLines';
import TimePicker from '../../components/TimePicker';
import { Colors, Spacing, Radius } from '../../utils/theme';
import {
  omerCountTonight, omerCountLine, omerWeeksLine, omerLiturgyLines,
  loadOmerReminder, saveAndSyncOmerReminder, loadOmerNusach, saveOmerNusach,
  OmerReminder, OmerNusach, DEFAULT_OMER_TIME,
} from '../../utils/omer';
import { tr } from '../../i18n/tr';

/** Tonight's count, its text by nusach, and the reminder setting. */
export default function OmerScreen() {
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const n = omerCountTonight(new Date());
  const [rem, setRem] = useState<OmerReminder>({ enabled: false, time: DEFAULT_OMER_TIME });
  const [nusach, setNusach] = useState<OmerNusach>('ashkenaz');

  useEffect(() => {
    loadOmerReminder().then(setRem);
    loadOmerNusach().then(setNusach);
  }, []);

  async function applyReminder(next: OmerReminder) {
    setRem(next);
    const ok = await saveAndSyncOmerReminder(next);
    if (!ok && next.enabled) {
      const off = { ...next, enabled: false };
      setRem(off);
      await saveAndSyncOmerReminder(off);
      Alert.alert(tr("אין הרשאה להתראות"), tr("כדי לקבל תזכורת יש לאפשר התראות לאפליקציה בהגדרות המכשיר."));
    }
  }

  function pickNusach(v: OmerNusach) {
    setNusach(v);
    saveOmerNusach(v);
  }

  const weeks = n === null ? '' : omerWeeksLine(n);
  return (
    <View style={st.container}>
      <ScreenHeader color={Colors.goldDeep} title={tr("ספירת העומר")} onBack={() => navigation.goBack()} />
      <ReadingView accent={Colors.goldDeep} contentContainerStyle={[st.content, { paddingBottom: bottom + 36 }]}>
        {n !== null && <Text style={st.count}>{tr("הערב ·")}{' '}{omerCountLine(n)}</Text>}
        {!!weeks && <Text style={st.weeks}>{weeks}</Text>}
        <Text style={st.note}>{tr("הספירה נאמרת בעמידה, לאחר צאת הכוכבים.")}</Text>

        <View style={st.nusachRow}>
          {([['ashkenaz', 'אשכנז'], ['sepharad', 'עדות המזרח']] as [OmerNusach, string][]).map(([k, label]) => (
            <TouchableOpacity
              key={k} style={[st.chip, nusach === k && st.chipOn]} onPress={() => pickNusach(k)}
              accessibilityRole="button" accessibilityState={{ selected: nusach === k }}
            >
              <Text style={[st.chipTxt, nusach === k && st.chipTxtOn]}>{tr(label)}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {n !== null && <PrayerLines lines={omerLiturgyLines(n, nusach)} />}

        <View style={st.remBox}>
          <Text style={st.remTitle}>{tr("תזכורת")}</Text>
          <View style={st.remRow}>
            <TouchableOpacity
              style={[st.remBtn, rem.enabled && st.remBtnOn]}
              onPress={() => applyReminder({ ...rem, enabled: !rem.enabled })}
              activeOpacity={0.8}
            >
              <Ionicons
                name={rem.enabled ? 'notifications' : 'notifications-outline'}
                size={15}
                color={rem.enabled ? Colors.white : Colors.gold}
              />
              <Text style={[st.remTxt, rem.enabled && st.remTxtOn]}>
                {rem.enabled ? tr("תזכורת פעילה") : tr("הזכר לי כל ערב")}
              </Text>
            </TouchableOpacity>
            {/* The time is always editable: picking one before switching the
                reminder on is how most people will first meet this. */}
            <TimePicker compact value={rem.time} onChange={(time) => applyReminder({ ...rem, time, enabled: true })} />
          </View>
        </View>
      </ReadingView>
    </View>
  );
}

const st = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content:   { padding: Spacing.lg },
  count:     { fontSize: 20, fontWeight: '800', color: Colors.goldDeep, textAlign: 'center' },
  weeks:     { fontSize: 14, color: Colors.textSecondary, textAlign: 'center', marginTop: 3 },
  note:      { fontSize: 12, color: Colors.textMuted, textAlign: 'center', marginTop: 8, marginBottom: Spacing.md },
  nusachRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  chip:      { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.border },
  chipOn:    { borderColor: Colors.gold, backgroundColor: Colors.gold + '18' },
  chipTxt:   { fontSize: 13.5, fontWeight: '600', color: Colors.textSecondary },
  chipTxtOn: { color: Colors.goldDeep, fontWeight: '800' },
  remBox:    { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.md, marginTop: Spacing.sm, alignItems: 'center' },
  remTitle:  { fontSize: 12, fontWeight: '800', color: Colors.textMuted, marginBottom: 8 },
  remRow:    { flexDirection: 'row', alignItems: 'center', gap: 10 },
  remBtn:    { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: Colors.gold + '80', borderRadius: Radius.full, paddingHorizontal: 12, paddingVertical: 6 },
  remBtnOn:  { backgroundColor: Colors.goldDeep, borderColor: Colors.goldDeep },
  remTxt:    { fontSize: 12.5, fontWeight: '700', color: Colors.goldDeep },
  remTxtOn:  { color: Colors.white },
});
