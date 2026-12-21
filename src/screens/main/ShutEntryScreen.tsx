import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { subscribeShutEntries, subscribeShutEntry } from '../../services/shut';
import { ShutEntry } from '../../types';
import { EntryRow, shutStyles as ss } from '../../components/ShutParts';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/** One published question and answer, with a few more on the same topic. */
export default function ShutEntryScreen() {
  const { entryId } = useRoute().params as { entryId: string };
  const navigation = useNavigation<any>();
  const [e, setE] = useState<ShutEntry | null | undefined>(undefined);
  const [all, setAll] = useState<ShutEntry[]>([]);

  useEffect(() => subscribeShutEntry(entryId, setE), [entryId]);
  useEffect(() => (e?.cityId ? subscribeShutEntries(e.cityId, setAll) : undefined), [e?.cityId]);

  const related = useMemo(() => (e
    ? all.filter((x) => x.id !== e.id && x.topicIds.some((t) => e.topicIds.includes(t))).slice(0, 3)
    : []), [all, e]);

  if (e === undefined) return <View style={[ss.screen, { justifyContent: 'center' }]}><ActivityIndicator color={Colors.primary} /></View>;
  if (e === null) return <View style={[ss.screen, ss.content]}><Text style={ss.p}>{tr('התשובה הוסרה מהמאגר.')}</Text></View>;

  const date = e.publishedAt.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <ScrollView style={ss.screen} contentContainerStyle={ss.content}>
      <View style={ss.chips}>
        {e.topicNames.filter(Boolean).map((n) => <Text key={n} style={s.topic}>{n}</Text>)}
      </View>
      <View style={ss.card}>
        <Text style={s.label}>{tr('שאלה')}</Text>
        <Text style={s.body} selectable>{e.question}</Text>
      </View>
      <View style={[ss.card, s.answer]}>
        <Text style={s.label}>{tr('תשובה')}</Text>
        <Text style={s.body} selectable>{e.answer}</Text>
        <Text style={s.by}>{e.rabbiName}{e.rabbiName ? ' · ' : ''}{date}</Text>
      </View>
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

const s = StyleSheet.create({
  topic: {
    fontSize: 13, fontWeight: '800', color: Colors.primary, backgroundColor: Colors.primary + '14',
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.full, overflow: 'hidden',
  },
  label: { fontSize: 13, fontWeight: '800', color: Colors.textSecondary, textAlign: 'right' },
  body: { fontSize: 16, color: Colors.text, textAlign: 'right', lineHeight: 26 },
  answer: { borderRightWidth: 4, borderRightColor: Colors.primary },
  by: { fontSize: 13, fontWeight: '700', color: Colors.primary, textAlign: 'left', marginTop: Spacing.xs },
});
