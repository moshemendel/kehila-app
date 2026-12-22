import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { shutOpenFor, useShutConfig } from '../../hooks/useShutConfig';
import { subscribeShutEntries, subscribeShutEntry } from '../../services/shut';
import { ShutEntry } from '../../types';
import { EntryRow, answeredBy, shutStyles as ss } from '../../components/ShutParts';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { tr } from '../../i18n/tr';

const dateOf = (d: Date) => d.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * One published question and answer, the follow-ups asked on it (from any
 * city), and a way to ask another — it goes to the rabbi who answered.
 */
export default function ShutEntryScreen() {
  const { entryId } = useRoute().params as { entryId: string };
  const navigation = useNavigation<any>();
  const { appUser, isGuest } = useAuth();
  const { city } = useCity(useCityId());
  const cfg = useShutConfig();
  const [e, setE] = useState<ShutEntry | null | undefined>(undefined);
  const [all, setAll] = useState<ShutEntry[]>([]);

  useEffect(() => subscribeShutEntry(entryId, setE), [entryId]);
  useEffect(() => subscribeShutEntries(setAll), []);

  const parent = useMemo(() => (e?.parentId ? all.find((x) => x.id === e.parentId) : undefined), [all, e?.parentId]);
  const followUps = useMemo(() => (e
    ? all.filter((x) => x.parentId === e.id).sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime())
    : []), [all, e]);
  const related = useMemo(() => (e
    ? all.filter((x) => x.id !== e.id && !x.parentId && x.id !== e.parentId
      && x.topicIds.some((t) => e.topicIds.includes(t))).slice(0, 3)
    : []), [all, e]);

  if (e === undefined) return <View style={[ss.screen, { justifyContent: 'center' }]}><ActivityIndicator color={Colors.primary} /></View>;
  if (e === null) return <View style={[ss.screen, ss.content]}><Text style={ss.p}>{tr('התשובה הוסרה מהמאגר.')}</Text></View>;

  function followUp() {
    if (isGuest || !appUser) {
      Alert.alert(tr('נדרשת התחברות'), tr('כדי לשאול שאלה יש להתחבר עם חשבון, כדי שהתשובה תגיע אליך.'), [
        { text: tr('ביטול'), style: 'cancel' },
        { text: tr('התחבר'), onPress: () => navigation.navigate('Auth') },
      ]);
      return;
    }
    navigation.navigate('AskQuestion', { parentShutId: e!.id });
  }

  return (
    <ScrollView style={ss.screen} contentContainerStyle={ss.content}>
      {parent && (
        <TouchableOpacity style={s.parent} onPress={() => navigation.push('ShutEntry', { entryId: parent.id })} accessibilityRole="link">
          <Ionicons name="return-up-forward-outline" size={16} color={Colors.primary} />
          <Text style={[ss.p, { flex: 1 }]} numberOfLines={2}>{tr('שאלת המשך על: {{q}}', { q: parent.question })}</Text>
        </TouchableOpacity>
      )}
      <View style={ss.chips}>
        {e.topicNames.filter(Boolean).map((n) => <Text key={n} style={s.topic}>{n}</Text>)}
        {!!e.shitaName && <Text style={[s.topic, s.shita]}>{e.shitaName}</Text>}
      </View>
      <QA e={e} />

      {followUps.length > 0 && (
        <>
          <Text style={ss.h2}>{tr('שאלות המשך')}</Text>
          {followUps.map((f) => <QA key={f.id} e={f} compact />)}
        </>
      )}

      {shutOpenFor(cfg, city?.shutSettings?.enabled) && (
        <TouchableOpacity style={ss.btnGhost} onPress={followUp} accessibilityRole="button">
          <Ionicons name="chatbubble-ellipses-outline" size={16} color={Colors.primary} />
          <Text style={ss.btnGhostTxt}>{tr('שאלת המשך על התשובה הזו')}</Text>
        </TouchableOpacity>
      )}

      {e.tags.length > 0 && <Text style={ss.p}>{e.tags.map((t) => `#${t}`).join('  ')}</Text>}
      {related.length > 0 && (
        <>
          <Text style={ss.h2}>{tr('עוד בנושא')}</Text>
          {related.map((r) => (
            <EntryRow key={r.id} e={r} onPress={() => navigation.push('ShutEntry', { entryId: r.id })} />
          ))}
        </>
      )}
    </ScrollView>
  );
}

/** A question and its answer, with who asked and who answered. */
function QA({ e, compact }: { e: ShutEntry; compact?: boolean }) {
  return (
    <>
      <View style={ss.card}>
        <Text style={s.label}>{e.askerLabel ? tr('שאלה · {{who}}', { who: e.askerLabel }) : tr('שאלה')}</Text>
        <Text style={[s.body, compact && { fontSize: 15 }]} selectable>{e.question}</Text>
      </View>
      <View style={[ss.card, s.answer]}>
        <Text style={s.label}>{tr('תשובה')}</Text>
        <Text style={[s.body, compact && { fontSize: 15 }]} selectable>{e.answer}</Text>
        <Text style={s.by}>{[answeredBy(e), dateOf(e.publishedAt)].filter(Boolean).join(' · ')}</Text>
      </View>
    </>
  );
}

const s = StyleSheet.create({
  topic: {
    fontSize: 13, fontWeight: '800', color: Colors.primary, backgroundColor: Colors.primary + '14',
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.full, overflow: 'hidden',
  },
  shita: { color: Colors.goldDeep, backgroundColor: Colors.gold + '22' },
  parent: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { fontSize: 13, fontWeight: '800', color: Colors.textSecondary, textAlign: 'left' },
  body: { fontSize: 16, color: Colors.text, textAlign: 'left', lineHeight: 26 },
  answer: { borderRightWidth: 4, borderRightColor: Colors.primary },
  by: { fontSize: 13, fontWeight: '700', color: Colors.primary, textAlign: 'left', marginTop: Spacing.xs },
});
