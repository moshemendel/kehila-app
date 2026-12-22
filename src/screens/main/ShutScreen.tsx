import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { shutOpenFor, useShutConfig } from '../../hooks/useShutConfig';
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
 * The שו"ת section: ask a rabbi, follow your own questions, and search what
 * the rabbis of every city published — by words, topic, tradition, or only
 * your own city's. A question goes to the asker's city first, and to קהילה's
 * team when the city has no one on shift (or no desk at all).
 */
export default function ShutScreen() {
  const navigation = useNavigation<any>();
  const { appUser, isGuest } = useAuth();
  const cityId = useCityId();
  const myCityId = appUser?.homeCityId || cityId;
  const { city } = useCity(cityId);
  const cfg = useShutConfig();
  const open = shutOpenFor(cfg, city?.shutSettings?.enabled);
  const [mine, setMine] = useState<HalachaQuestion[] | null>(null);
  const [entries, setEntries] = useState<ShutEntry[] | null>(null);
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState<string | null>(null);
  const [shita, setShita] = useState<string | null>(null);
  const [myCity, setMyCity] = useState(false);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    if (!appUser?.uid || isGuest) { setMine([]); return; }
    return subscribeMyQuestions(appUser.uid, setMine);
  }, [appUser?.uid, isGuest]);
  useEffect(() => subscribeShutEntries(setEntries), []);
  useEffect(() => setShown(PAGE), [q, topic, shita, myCity]);

  const followUps = useMemo(() => {
    const m = new Map<string, number>();
    (entries ?? []).forEach((e) => { if (e.parentId) m.set(e.parentId, (m.get(e.parentId) ?? 0) + 1); });
    return m;
  }, [entries]);

  // Chips only for what the archive has: topics in the national order, traditions likewise.
  const topicChips = useMemo(() => {
    const used = new Set((entries ?? []).flatMap((e) => e.topicIds));
    return (cfg?.topics ?? []).filter((t) => used.has(t.id));
  }, [entries, cfg]);
  const shitaChips = useMemo(() => {
    const used = new Set((entries ?? []).map((e) => e.shitaId).filter(Boolean));
    return (cfg?.shitot ?? []).filter((x) => used.has(x.id));
  }, [entries, cfg]);
  const hasMyCity = useMemo(() => (entries ?? []).some((e) => e.cityId === myCityId), [entries, myCityId]);

  const searching = !!q.trim() || !!topic || !!shita || myCity;
  const results = useMemo(() => {
    const pool = (entries ?? []).filter((e) => (!topic || e.topicIds.includes(topic))
      && (!shita || e.shitaId === shita)
      && (!myCity || e.cityId === myCityId)
      // Browsing shows each thread once, by its first answer; a search finds follow-ups too.
      && (!!q.trim() || !e.parentId));
    return search(pool, q);
  }, [entries, q, topic, shita, myCity, myCityId]);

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

  const isRabbiSide = readsShutQuestionsIn(appUser, appUser?.homeCityId ?? '') || !!appUser?.kehilaRabbiId;

  return (
    <ScrollView style={ss.screen} contentContainerStyle={ss.content} keyboardShouldPersistTaps="handled">
      <View style={ss.card}>
        <Text style={ss.h2}>{tr('שאלו את הרב')}</Text>
        <Text style={ss.p}>
          {city?.shutSettings?.enabled
            ? tr('השאלה מגיעה לרב התורן בעיר בנושא שבחרת. כשאין רב במשמרת, עונה צוות הרבנים של קהילה. התשובה תגיע אליך בהתראה.')
            : tr('השאלה מגיעה לרב תורן בצוות הרבנים של קהילה, והתשובה תגיע אליך בהתראה.')}
        </Text>
        <TouchableOpacity style={[ss.btn, !open && { opacity: 0.5 }]} onPress={ask}
          accessibilityRole="button" disabled={!open}>
          <Ionicons name="chatbubble-ellipses-outline" size={18} color={Colors.white} />
          <Text style={ss.btnTxt}>{tr('שאלה חדשה')}</Text>
        </TouchableOpacity>
        {!open && <Text style={ss.p}>{tr('שליחת שאלות תיפתח בקרוב. בינתיים אפשר לחפש במאגר.')}</Text>}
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
            <QuestionRow key={m.id} q={m} topics={cfg?.topics} unread={m.askerUnread}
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
      {(topicChips.length > 0 || hasMyCity) && (
        <View style={ss.chips}>
          <Chip label={tr('הכל')} active={!topic && !myCity} onPress={() => { setTopic(null); setMyCity(false); }} />
          {hasMyCity && <Chip label={tr('מהעיר שלי')} active={myCity} onPress={() => setMyCity((v) => !v)} color={Colors.gold} />}
          {topicChips.map((t) => (
            <Chip key={t.id} label={t.name} active={topic === t.id} onPress={() => setTopic(topic === t.id ? null : t.id)} />
          ))}
        </View>
      )}
      {shitaChips.length > 0 && (
        <View style={ss.chips}>
          {shitaChips.map((x) => (
            <Chip key={x.id} label={x.name} active={shita === x.id} color={Colors.goldDeep}
              onPress={() => setShita(shita === x.id ? null : x.id)} />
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
                <EntryRow key={e.id} e={e} followUps={followUps.get(e.id) ?? 0}
                  onPress={() => navigation.navigate('ShutEntry', { entryId: e.id })} />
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
