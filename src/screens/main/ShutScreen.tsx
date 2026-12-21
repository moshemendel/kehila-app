import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { subscribeMyQuestions, subscribeShutEntries } from '../../services/shut';
import { readsShutQuestionsIn } from '../../utils/roles';
import { search } from '../../utils/shutSearch';
import { HalachaQuestion, ShutEntry } from '../../types';
import { QuestionRow, EntryRow, Chip, EmptyNote, shutStyles as ss } from '../../components/ShutParts';
import { Colors } from '../../utils/theme';
import { AppAlert as Alert } from '../../components/AppAlert';
import { tr } from '../../i18n/tr';

const PAGE = 30;

/**
 * The שו"ת section: ask the city's rabbis, follow your own questions, and
 * search what the rabbis published — by topic and by words.
 */
export default function ShutScreen() {
  const navigation = useNavigation<any>();
  const { appUser, isGuest } = useAuth();
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const settings = city?.shutSettings;
  const [mine, setMine] = useState<HalachaQuestion[] | null>(null);
  const [entries, setEntries] = useState<ShutEntry[] | null>(null);
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    if (!appUser?.uid || isGuest) { setMine([]); return; }
    return subscribeMyQuestions(appUser.uid, setMine);
  }, [appUser?.uid, isGuest]);
  useEffect(() => subscribeShutEntries(cityId, setEntries), [cityId]);
  useEffect(() => setShown(PAGE), [q, topic]);

  // Topics that have entries, in the city's order, then any that were removed since.
  const topicChips = useMemo(() => {
    const used = new Set((entries ?? []).flatMap((e) => e.topicIds));
    return (settings?.topics ?? []).filter((t) => used.has(t.id));
  }, [entries, settings]);

  const results = useMemo(() => {
    const pool = (entries ?? []).filter((e) => !topic || e.topicIds.includes(topic));
    return search(pool, q);
  }, [entries, q, topic]);

  function ask() {
    if (isGuest || !appUser) {
      Alert.alert(tr('נדרשת התחברות'), tr('כדי לשאול שאלה יש להתחבר עם חשבון, כדי שהתשובה תגיע אליך.'), [
        { text: tr('ביטול'), style: 'cancel' },
        { text: tr('התחבר'), onPress: () => navigation.navigate('Auth', { returnTo: 'AskQuestion' }) },
      ]);
      return;
    }
    navigation.navigate('AskQuestion');
  }

  const isRabbiSide = readsShutQuestionsIn(appUser, cityId);
  const fallbackName = city?.halachaRabbis?.find((r) => r.id === settings?.fallbackRabbiId)?.name;
  const searching = !!q.trim() || !!topic;

  return (
    <ScrollView style={ss.screen} contentContainerStyle={ss.content} keyboardShouldPersistTaps="handled">
      <View style={ss.card}>
        <Text style={ss.h2}>{tr('שאלו את הרב')}</Text>
        <Text style={ss.p}>
          {fallbackName
            ? tr('מערכת ההלכה של העיר בראשות {{name}}. השאלה מגיעה לרב התורן בנושא, והתשובה תגיע אליך בהתראה.', { name: fallbackName })
            : tr('מערכת ההלכה של העיר. השאלה מגיעה לרב התורן בנושא, והתשובה תגיע אליך בהתראה.')}
        </Text>
        <TouchableOpacity style={[ss.btn, !settings?.enabled && { opacity: 0.5 }]} onPress={ask}
          accessibilityRole="button" disabled={!settings?.enabled}>
          <Ionicons name="chatbubble-ellipses-outline" size={18} color={Colors.white} />
          <Text style={ss.btnTxt}>{tr('שאלה חדשה')}</Text>
        </TouchableOpacity>
      </View>

      {isRabbiSide && (
        <TouchableOpacity style={ss.btnGhost} onPress={() => navigation.navigate('ShutInbox')} accessibilityRole="button">
          <Ionicons name="file-tray-full-outline" size={18} color={Colors.primary} />
          <Text style={ss.btnGhostTxt}>{tr('תיבת השאלות לרבנים')}</Text>
        </TouchableOpacity>
      )}

      {!!mine?.length && (
        <>
          <Text style={ss.h2}>{tr('השאלות שלי')}</Text>
          {mine.map((m) => (
            <QuestionRow key={m.id} q={m} settings={settings} unread={m.askerUnread}
              onPress={() => navigation.navigate('HalachaQuestion', { questionId: m.id })} />
          ))}
        </>
      )}

      <Text style={ss.h2}>{tr('מאגר השו"ת')}</Text>
      <View style={[ss.input, { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }]}>
        <Ionicons name="search" size={18} color={Colors.textMuted} />
        <TextInput
          style={{ flex: 1, fontSize: 15, color: Colors.text, textAlign: 'right', paddingVertical: 6 }}
          value={q} onChangeText={setQ} placeholder={tr('חיפוש במאגר, למשל: פלטה בשבת')}
          placeholderTextColor={Colors.textMuted} returnKeyType="search" accessibilityLabel={tr('חיפוש')}
        />
        {!!q && (
          <TouchableOpacity onPress={() => setQ('')} accessibilityLabel={tr('ניקוי')}>
            <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
      {topicChips.length > 0 && (
        <View style={ss.chips}>
          <Chip label={tr('הכל')} active={!topic} onPress={() => setTopic(null)} />
          {topicChips.map((t) => (
            <Chip key={t.id} label={t.name} active={topic === t.id} onPress={() => setTopic(topic === t.id ? null : t.id)} />
          ))}
        </View>
      )}

      {entries === null
        ? <ActivityIndicator color={Colors.primary} />
        : results.length === 0
          ? <EmptyNote icon="search-outline" text={searching ? tr('לא נמצאו תשובות. אפשר לשאול את הרב.') : tr('עדיין לא פורסמו שאלות ותשובות.')} />
          : (
            <>
              {searching && <Text style={ss.p}>{results.length === 1 ? tr('תוצאה אחת') : tr('{{n}} תוצאות', { n: results.length })}</Text>}
              {results.slice(0, shown).map((e) => (
                <EntryRow key={e.id} e={e} onPress={() => navigation.navigate('ShutEntry', { entryId: e.id })} />
              ))}
              {results.length > shown && (
                <TouchableOpacity style={ss.btnGhost} onPress={() => setShown((n) => n + PAGE)}>
                  <Text style={ss.btnGhostTxt}>{tr('עוד תוצאות')}</Text>
                </TouchableOpacity>
              )}
            </>
          )}
    </ScrollView>
  );
}
