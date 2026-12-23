import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useShutConfig } from '../../hooks/useShutConfig';
import { leastDisplay, questionAction, subscribeQuestion, subscribeShutEntry } from '../../services/shut';
import { HalachaQuestion, ShutAskerDisplay, ShutEntry } from '../../types';
import { Chip, DisplayChoice, shutStyles as ss } from '../../components/ShutParts';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/**
 * The rabbi's version for the archive. Starts from the question as asked and
 * his answer, for him to reword: what is published is only what he writes
 * here, never the asker's text as sent.
 */
export default function PublishShutScreen() {
  const { questionId } = useRoute().params as { questionId: string };
  const navigation = useNavigation<any>();
  const [q, setQ] = useState<HalachaQuestion | null | undefined>(undefined);
  const [entry, setEntry] = useState<ShutEntry | null | undefined>(undefined);
  const topics = useShutConfig()?.topics ?? [];
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [tags, setTags] = useState('');
  const [display, setDisplay] = useState<ShutAskerDisplay>('anon');
  const [busy, setBusy] = useState(false);
  const filled = useRef(false);

  useEffect(() => subscribeQuestion(questionId, setQ), [questionId]);
  useEffect(() => {
    if (q === undefined) return;
    if (!q?.publishedShutId) { setEntry(null); return; }
    return subscribeShutEntry(q.publishedShutId, setEntry);
  }, [q?.publishedShutId, q === undefined]);

  // Fill the form once, from the published version if there is one.
  useEffect(() => {
    if (filled.current || !q || entry === undefined) return;
    filled.current = true;
    const asked = q.askerDisplay ?? 'anon';
    setDisplay(entry?.rabbiDisplay ? leastDisplay(asked, entry.rabbiDisplay) : asked);
    if (entry) {
      setQuestion(entry.question); setAnswer(entry.answer);
      setTopicIds(entry.topicIds); setTags(entry.tags.join(', '));
    } else {
      setQuestion(q.messages.filter((m) => m.from === 'asker').map((m) => m.text).join('\n\n'));
      setAnswer(q.messages.filter((m) => m.from === 'rabbi').map((m) => m.text).join('\n\n'));
      setTopicIds(q.topicId !== 'other' ? [q.topicId] : []);
    }
  }, [q, entry]);

  if (q === undefined || entry === undefined) {
    return <View style={[ss.screen, { justifyContent: 'center' }]}><ActivityIndicator color={Colors.primary} /></View>;
  }
  if (!q || !q.publishConsent) {
    return <View style={[ss.screen, ss.content]}><Text style={ss.p}>{tr('השואל לא הסכים לפרסום השאלה.')}</Text></View>;
  }

  const ready = question.trim().length >= 5 && answer.trim().length >= 2 && !busy;

  async function publish() {
    setBusy(true);
    try {
      await questionAction(q!.id, {
        action: 'publish', question: question.trim(), answer: answer.trim(), topicIds,
        tags: tags.split(/[,،\n]/).map((t) => t.trim()).filter(Boolean),
        askerDisplay: display,
      });
      Alert.alert(tr('פורסם'), tr('השאלה והתשובה פורסמו במאגר השו"ת.'));
      navigation.goBack();
    } catch (e: any) {
      Alert.alert(tr('שגיאה'), e?.message ?? tr('הפרסום נכשל'));
    } finally {
      setBusy(false);
    }
  }

  function unpublish() {
    Alert.alert(tr('הסרה מהמאגר'), tr('השאלה והתשובה יוסרו מהמאגר.'), [
      { text: tr('ביטול'), style: 'cancel' },
      {
        text: tr('הסרה'), style: 'destructive', onPress: async () => {
          setBusy(true);
          try { await questionAction(q!.id, { action: 'unpublish' }); navigation.goBack(); }
          catch (e: any) { Alert.alert(tr('שגיאה'), e?.message ?? tr('ההסרה נכשלה')); }
          finally { setBusy(false); }
        },
      },
    ]);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={ss.screen} contentContainerStyle={ss.content} keyboardShouldPersistTaps="handled">
        <View style={[ss.card, { borderRightWidth: 4, borderRightColor: Colors.warning }]}>
          <Text style={ss.p}>
            {tr('לפני הפרסום: יש למחוק שמות, מקומות, תאריכים וכל פרט שיכול לזהות את השואל. מה שנכתב כאן הוא מה שיתפרסם.')}
          </Text>
        </View>

        <View style={ss.card}>
          <Text style={ss.label}>{tr('נוסח השאלה לפרסום')}</Text>
          <TextInput style={[ss.input, { minHeight: 110, textAlignVertical: 'top' }]} value={question}
            onChangeText={setQuestion} multiline maxLength={4000} />
        </View>

        <View style={ss.card}>
          <Text style={ss.label}>{tr('נוסח התשובה')}</Text>
          <TextInput style={[ss.input, { minHeight: 160, textAlignVertical: 'top' }]} value={answer}
            onChangeText={setAnswer} multiline maxLength={8000} />
        </View>

        {topics.length > 0 && (
          <View style={ss.card}>
            <Text style={ss.label}>{tr('נושאים במאגר')}</Text>
            <View style={ss.chips}>
              {topics.map((t) => (
                <Chip key={t.id} label={t.name} active={topicIds.includes(t.id)}
                  onPress={() => setTopicIds((cur) => (cur.includes(t.id) ? cur.filter((x) => x !== t.id) : [...cur, t.id]))} />
              ))}
            </View>
          </View>
        )}

        <View style={ss.card}>
          <Text style={ss.label}>{tr('איך יופיע השואל')}</Text>
          <Text style={ss.p}>
            {tr('השואל בחר: {{how}}. אפשר להסתיר יותר, לא פחות.', {
              how: tr({ name: 'שם ואות ראשונה', initials: 'ראשי תיבות', anon: 'בעילום שם' }[q.askerDisplay ?? 'anon']),
            })}
          </Text>
          <DisplayChoice value={display} onChange={setDisplay} cityName="" max={q.askerDisplay ?? 'anon'} />
        </View>

        <View style={ss.card}>
          <Text style={ss.label}>{tr('מילות מפתח לחיפוש (מופרדות בפסיק)')}</Text>
          <TextInput style={ss.input} value={tags} onChangeText={setTags}
            placeholder={tr('למשל: פלטה, חימום, תבשיל')} placeholderTextColor={Colors.textMuted} />
        </View>

        <TouchableOpacity style={[ss.btn, !ready && { opacity: 0.5 }]} onPress={publish} disabled={!ready}>
          {busy ? <ActivityIndicator color={Colors.white} /> : <Ionicons name="globe-outline" size={18} color={Colors.white} />}
          <Text style={ss.btnTxt}>{entry ? tr('עדכון הפרסום') : tr('פרסום במאגר')}</Text>
        </TouchableOpacity>
        {entry && (
          <TouchableOpacity style={[ss.btnGhost, { borderColor: Colors.danger }]} onPress={unpublish} disabled={busy}>
            <Ionicons name="trash-outline" size={16} color={Colors.danger} />
            <Text style={[ss.btnGhostTxt, { color: Colors.danger }]}>{tr('הסרה מהמאגר')}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
