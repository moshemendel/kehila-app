import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Switch,
  KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCity } from '../../hooks/useCity';
import { subscribeQuestion, questionAction, QuestionAction } from '../../services/shut';
import { readsShutQuestionsIn } from '../../utils/roles';
import { HalachaQuestion, ShutMessage } from '../../types';
import { statusText, topicLabel, rabbiLabel, shutStyles as ss } from '../../components/ShutParts';
import SelectSheet from '../../components/SelectSheet';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { tr } from '../../i18n/tr';

const MINHAG_LABEL: Record<string, string> = {
  sefaradi: 'ספרדי', ashkenazi: 'אשכנזי', teimani: 'תימני', chabad: 'חב"ד', any: 'לא צוין',
};

/**
 * One question and its thread. The asker reads the answer and may follow up;
 * a rabbi of the city takes it, answers, passes it on or corrects its topic.
 */
export default function HalachaQuestionScreen() {
  const { questionId } = useRoute().params as { questionId: string };
  const { appUser } = useAuth();
  const navigation = useNavigation<any>();
  const [q, setQ] = useState<HalachaQuestion | null | undefined>(undefined);
  const { city } = useCity(q?.cityId ?? '');
  const settings = city?.shutSettings;
  const rabbis = city?.halachaRabbis ?? [];
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'transfer' | 'topic' | null>(null);

  useEffect(() => subscribeQuestion(questionId, setQ), [questionId]);

  const isAsker = !!q && q.askerUid === appUser?.uid;
  const isRabbiSide = !!q && !isAsker && readsShutQuestionsIn(appUser, q.cityId);
  const myRabbiId = appUser?.halachaRabbiIds?.[0];

  // Opening an answer marks it read.
  useEffect(() => {
    if (q && isAsker && q.askerUnread) questionAction(q.id, { action: 'markRead' }).catch(() => {});
  }, [q?.askerUnread, isAsker]);

  async function run(key: string, a: QuestionAction, after?: () => void) {
    if (!q) return;
    setBusy(key);
    try {
      await questionAction(q.id, a);
      after?.();
    } catch (e: any) {
      Alert.alert(tr('שגיאה'), e?.message ?? tr('הפעולה נכשלה'));
    } finally {
      setBusy(null);
    }
  }

  if (q === undefined) return <View style={[ss.screen, { justifyContent: 'center' }]}><ActivityIndicator color={Colors.primary} /></View>;
  if (q === null) return <View style={[ss.screen, ss.content]}><Text style={ss.p}>{tr('השאלה לא נמצאה.')}</Text></View>;

  const st = statusText(q);
  const canWrite = isAsker || (isRabbiSide && !!myRabbiId);
  const answered = q.status === 'answered';

  function send() {
    const text = draft.trim();
    if (text.length < 2) return;
    if (isAsker) return run('send', { action: 'followUp', text }, () => setDraft(''));
    Alert.alert(tr('שליחת התשובה'), tr('התשובה תישלח לשואל עם התראה.'), [
      { text: tr('ביטול'), style: 'cancel' },
      { text: tr('שליחה'), onPress: () => run('send', { action: 'answer', text }, () => setDraft('')) },
    ]);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={ss.screen} contentContainerStyle={ss.content} keyboardShouldPersistTaps="handled">
        <View style={ss.card}>
          <View style={s.metaRow}>
            <Text style={s.topic}>{topicLabel(settings, q.topicId)}</Text>
            <Text style={[s.status, { color: st.color }]}>{st.text}</Text>
          </View>
          {isRabbiSide && (
            <Text style={ss.p}>
              {tr('מנהג השואל: {{m}}', { m: tr(MINHAG_LABEL[q.minhag ?? 'any']) })}
              {' · '}
              {q.publishConsent ? tr('מסכים לפרסום בעילום שם') : tr('לא לפרסום')}
              {q.assignedRabbiId ? ` · ${tr('אצל: {{name}}', { name: rabbiLabel(rabbis, q.assignedRabbiId) })}` : ''}
              {q.claimedAt ? ` · ${tr('נלקחה לטיפול')}` : ''}
            </Text>
          )}
        </View>

        {q.messages.map((m, i) => <Bubble key={i} m={m} mine={isAsker ? m.from === 'asker' : m.from === 'rabbi' && m.rabbiId === myRabbiId} />)}

        {isRabbiSide && !answered && (
          <View style={s.actions}>
            {!!myRabbiId && !q.claimedAt && (
              <TouchableOpacity style={ss.btnGhost} onPress={() => run('claim', { action: 'claim' })} disabled={!!busy}>
                <Ionicons name="hand-left-outline" size={16} color={Colors.primary} />
                <Text style={ss.btnGhostTxt}>{tr('אקח את זה')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={ss.btnGhost} onPress={() => setSheet('transfer')} disabled={!!busy}>
              <Ionicons name="swap-horizontal-outline" size={16} color={Colors.primary} />
              <Text style={ss.btnGhostTxt}>{tr('העברה לרב אחר')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={ss.btnGhost} onPress={() => setSheet('topic')} disabled={!!busy}>
              <Ionicons name="pricetag-outline" size={16} color={Colors.primary} />
              <Text style={ss.btnGhostTxt}>{tr('שינוי נושא')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {isRabbiSide && answered && !!myRabbiId && (
          q.publishConsent ? (
            <TouchableOpacity style={ss.btnGhost} onPress={() => navigation.navigate('PublishShut', { questionId: q.id })}>
              <Ionicons name={q.publishedShutId ? 'create-outline' : 'globe-outline'} size={16} color={Colors.primary} />
              <Text style={ss.btnGhostTxt}>{q.publishedShutId ? tr('פורסם במאגר · עריכה') : tr('פרסום במאגר השו"ת')}</Text>
            </TouchableOpacity>
          ) : <Text style={ss.p}>{tr('השואל לא הסכים לפרסום.')}</Text>
        )}

        {isAsker && (
          <View style={[ss.card, { flexDirection: 'row', alignItems: 'center' }]}>
            <View style={{ flex: 1 }}>
              <Text style={ss.label}>{tr('מסכים לפרסום בעילום שם')}</Text>
              {!!q.publishedShutId && <Text style={ss.p}>{tr('פורסם במאגר. כיבוי יסיר את הפרסום.')}</Text>}
            </View>
            <Switch value={q.publishConsent} disabled={!!busy}
              onValueChange={(v) => run('consent', { action: 'setConsent', publishConsent: v })}
              trackColor={{ true: Colors.primaryLight, false: Colors.border }} />
          </View>
        )}

        {canWrite && (isAsker ? answered || q.messages.length > 0 : true) && (
          <View style={ss.card}>
            <Text style={ss.label}>
              {isAsker ? (answered ? tr('שאלת המשך') : tr('הוספה לשאלה')) : (answered ? tr('תוספת לתשובה') : tr('תשובה'))}
            </Text>
            <TextInput
              style={[ss.input, { minHeight: 100, textAlignVertical: 'top' }]}
              value={draft} onChangeText={setDraft} multiline maxLength={3000}
              placeholderTextColor={Colors.textMuted}
            />
            <TouchableOpacity style={[ss.btn, (draft.trim().length < 2 || !!busy) && { opacity: 0.5 }]}
              onPress={send} disabled={draft.trim().length < 2 || !!busy}>
              {busy === 'send' ? <ActivityIndicator color={Colors.white} /> : <Ionicons name="send" size={16} color={Colors.white} />}
              <Text style={ss.btnTxt}>{isAsker ? tr('שליחה') : tr('שליחת תשובה')}</Text>
            </TouchableOpacity>
          </View>
        )}
        {isRabbiSide && !myRabbiId && (
          <Text style={ss.p}>{tr('החשבון שלך אינו מקושר לרב ברשימה, ולכן אפשר להעביר שאלות אך לא לענות.')}</Text>
        )}
      </ScrollView>

      <SelectSheet
        visible={sheet === 'transfer'}
        title={tr('העברה לרב')}
        options={rabbis.filter((r) => r.id !== q.assignedRabbiId).map((r) => r.id)}
        labelFor={(id) => rabbiLabel(rabbis, id)}
        selected={[]}
        onSelect={(id) => { setSheet(null); run('transfer', { action: 'transfer', rabbiId: id }); }}
        onClose={() => setSheet(null)}
      />
      <SelectSheet
        visible={sheet === 'topic'}
        title={tr('נושא השאלה')}
        options={[...(settings?.topics ?? []).map((t) => t.id), 'other']}
        labelFor={(id) => topicLabel(settings, id)}
        selected={[q.topicId]}
        onSelect={(id) => { setSheet(null); if (id !== q.topicId) run('topic', { action: 'setTopic', topicId: id }); }}
        onClose={() => setSheet(null)}
      />
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, mine }: { m: ShutMessage; mine: boolean }) {
  const rabbi = m.from === 'rabbi';
  const when = m.at.toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  return (
    <View style={[s.bubble, rabbi ? s.rabbi : s.asker, mine && s.mine]}>
      <Text style={s.who}>{rabbi ? (m.rabbiName || tr('הרב')) : tr('השואל')} · {when}</Text>
      <Text style={s.body} selectable>{m.text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  topic: {
    fontSize: 13, fontWeight: '800', color: Colors.primary, backgroundColor: Colors.primary + '14',
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.full, overflow: 'hidden',
  },
  status: { flex: 1, fontSize: 13, fontWeight: '700', textAlign: 'left' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  bubble: { borderRadius: Radius.md, padding: Spacing.md, gap: 6, maxWidth: '92%' },
  asker: { backgroundColor: Colors.cardBackground, alignSelf: 'flex-start', borderWidth: 1, borderColor: Colors.border },
  rabbi: { backgroundColor: Colors.primary + '12', alignSelf: 'flex-end', borderWidth: 1, borderColor: Colors.primary + '33' },
  mine: { borderColor: Colors.primary },
  who: { fontSize: 12, fontWeight: '700', color: Colors.textSecondary, textAlign: 'right' },
  body: { fontSize: 15, color: Colors.text, textAlign: 'right', lineHeight: 23 },
});
