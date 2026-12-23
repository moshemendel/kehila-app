import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Switch,
  KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCity } from '../../hooks/useCity';
import { useShutConfig } from '../../hooks/useShutConfig';
import { subscribeQuestion, questionAction, QuestionAction, KEHILA, myShutDesks } from '../../services/shut';
import { readsShutQuestionsIn } from '../../utils/roles';
import { HalachaQuestion, ShutAskerDisplay, ShutMessage } from '../../types';
import { statusText, topicLabel, rabbiLabel, DisplayChoice, shutStyles as ss } from '../../components/ShutParts';
import SelectSheet from '../../components/SelectSheet';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors, Spacing, Radius } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/** Questions asked before the shitot list carry a minhag. */
const MINHAG_LABEL: Record<string, string> = {
  sefaradi: 'ספרדי', ashkenazi: 'אשכנזי', teimani: 'תימני', chabad: 'חב"ד', any: 'לא צוין',
};
const DISPLAY_LABEL: Record<ShutAskerDisplay, string> = { name: 'שם ואות ראשונה', initials: 'ראשי תיבות', anon: 'בעילום שם' };

/**
 * One question and its thread. The asker reads the answer, may follow up and
 * chooses how to be named if it is published. A rabbi of a desk it went
 * through — the city's or קהילה's — takes it, answers, passes it on (also to
 * קהילה's team) or corrects its topic.
 */
export default function HalachaQuestionScreen() {
  const { questionId } = useRoute().params as { questionId: string };
  const { appUser } = useAuth();
  const navigation = useNavigation<any>();
  const [q, setQ] = useState<HalachaQuestion | null | undefined>(undefined);
  const cfg = useShutConfig();
  const topics = cfg?.topics;
  // The asker's city names them; the rabbis are those of the desk holding it.
  const { city: askerCity } = useCity(q?.cityId ?? '');
  const deskId = q?.deskId ?? q?.cityId ?? '';
  const { city: deskCity } = useCity(deskId && deskId !== KEHILA ? deskId : '');
  const { city: homeCity } = useCity(appUser?.homeCityId ?? '');
  const rabbisOf = (id: string) => (id === KEHILA ? cfg?.kehilaRabbis ?? [] : id === deskId ? deskCity?.halachaRabbis ?? [] : homeCity?.halachaRabbis ?? []);
  const rabbis = rabbisOf(deskId);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'transfer' | 'topic' | null>(null);

  useEffect(() => subscribeQuestion(questionId, setQ), [questionId]);

  const isAsker = !!q && q.askerUid === appUser?.uid;
  // As the server picks: my identity at the desk holding it, else at one it went through.
  const readsCity = readsShutQuestionsIn(appUser, appUser?.homeCityId ?? '');
  const mine = myShutDesks(appUser, readsCity);
  const qDesks = q?.desks ?? [deskId];
  const me = mine.find((d) => d.deskId === deskId) ?? mine.find((d) => qDesks.includes(d.deskId));
  const isRabbiSide = !!q && !isAsker && !!me;
  const myRabbiId = me?.rabbiId;
  const myDeskId = me?.deskId ?? '';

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
  const shitaName = q.shitaId && q.shitaId !== 'any'
    ? cfg?.shitot.find((x) => x.id === q.shitaId)?.name
    : q.minhag && q.minhag !== 'any' ? tr(MINHAG_LABEL[q.minhag]) : undefined;
  // Pass on to a rabbi of my desk, or to קהילה's team. "desk|rabbi".
  const transferOptions = [
    ...(myDeskId ? rabbisOf(myDeskId).map((r) => `${myDeskId}|${r.id}`) : []),
    ...(myDeskId !== KEHILA ? (cfg?.kehilaRabbis ?? []).map((r) => `${KEHILA}|${r.id}`) : []),
  ].filter((o) => o !== `${deskId}|${q.assignedRabbiId}`);
  const transferLabel = (o: string) => {
    const [d, r] = o.split('|');
    const name = rabbiLabel(rabbisOf(d), r);
    return d === KEHILA && myDeskId !== KEHILA ? `${name} · ${tr('צוות קהילה')}` : name;
  };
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
            <Text style={s.topic}>{topicLabel(topics, q.topicId)}</Text>
            <Text style={[s.status, { color: st.color }]}>{st.text}</Text>
          </View>
          {isRabbiSide && (
            <Text style={ss.p}>
              {shitaName ? tr('שיטה: {{m}}', { m: shitaName }) : tr('שיטה: לא צוינה')}
              {' · '}
              {q.publishConsent
                ? tr('מסכים לפרסום ({{how}})', { how: tr(DISPLAY_LABEL[q.askerDisplay ?? 'anon']) })
                : tr('לא לפרסום')}
              {askerCity?.name ? ` · ${tr('מ{{city}}', { city: askerCity.name })}` : ''}
              {q.assignedRabbiId ? ` · ${tr('אצל: {{name}}', { name: rabbiLabel(rabbis, q.assignedRabbiId) })}` : ''}
              {deskId === KEHILA ? ` (${tr('צוות קהילה')})` : ''}
              {q.claimedAt ? ` · ${tr('נלקחה לטיפול')}` : ''}
            </Text>
          )}
          {!!q.parentShutId && (
            <TouchableOpacity style={s.metaRow} onPress={() => navigation.navigate('ShutEntry', { entryId: q.parentShutId })}
              accessibilityRole="link">
              <Ionicons name="return-up-forward-outline" size={16} color={Colors.primary} />
              <Text style={[ss.p, { color: Colors.primary }]}>{tr('שאלת המשך על תשובה במאגר')}</Text>
            </TouchableOpacity>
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
          <View style={ss.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={ss.label}>{tr('מסכים לפרסום במאגר השו"ת')}</Text>
                {!!q.publishedShutId && <Text style={ss.p}>{tr('פורסם במאגר. כיבוי יסיר את הפרסום.')}</Text>}
              </View>
              <Switch value={q.publishConsent} disabled={!!busy}
                onValueChange={(v) => run('consent', { action: 'setConsent', publishConsent: v })}
                trackColor={{ true: Colors.primaryLight, false: Colors.border }} />
            </View>
            {q.publishConsent && (
              <DisplayChoice value={q.askerDisplay ?? 'anon'} disabled={!!busy}
                onChange={(d) => d !== q.askerDisplay && run('display', { action: 'setDisplay', askerDisplay: d })}
                displayName={appUser?.displayName ?? ''} cityName={askerCity?.name ?? ''} />
            )}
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
        options={transferOptions}
        labelFor={transferLabel}
        selected={[]}
        onSelect={(o) => {
          setSheet(null);
          const [d, r] = o.split('|');
          run('transfer', { action: 'transfer', deskId: d, rabbiId: r });
        }}
        onClose={() => setSheet(null)}
      />
      <SelectSheet
        visible={sheet === 'topic'}
        title={tr('נושא השאלה')}
        options={[...(topics ?? []).map((t) => t.id), 'other']}
        labelFor={(id) => topicLabel(topics, id)}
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
  who: { fontSize: 12, fontWeight: '700', color: Colors.textSecondary, textAlign: 'left' },
  body: { fontSize: 15, color: Colors.text, textAlign: 'left', lineHeight: 23 },
});
