import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, Switch, ActivityIndicator,
  KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { useShutConfig } from '../../hooks/useShutConfig';
import { askQuestion, describeDue, findSimilarShut, KEHILA, SimilarShut, subscribeShutEntry, topicById } from '../../services/shut';
import { ShutAskerDisplay, ShutEntry } from '../../types';
import { Chip, DisplayChoice, answeredBy, shutStyles as ss } from '../../components/ShutParts';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors, Spacing } from '../../utils/theme';
import { tr } from '../../i18n/tr';

/**
 * A new question: topic (which decides who answers), the text, optionally the
 * halachic tradition to answer by, and how the asker is named if published.
 * With parentShutId it is a follow-up on an answer in the archive: it goes to
 * the rabbi who wrote that answer, and takes its topic.
 *
 * Before a new question goes out, the archive is checked for answers to the
 * same question; the asker may read one, ask a follow-up on it, or send anyway.
 */
export default function AskQuestionScreen() {
  const navigation = useNavigation<any>();
  const { parentShutId, text: initialText } = (useRoute().params ?? {}) as { parentShutId?: string; text?: string };
  const { appUser } = useAuth();
  const cityId = useCityId();
  // The asker is named by the city they live in, as the server does.
  const { city: homeCity } = useCity(appUser?.homeCityId || cityId);
  const cfg = useShutConfig();
  const topics = cfg?.topics ?? [];
  const shitot = cfg?.shitot ?? [];
  const [parent, setParent] = useState<ShutEntry | null | undefined>(parentShutId ? undefined : null);
  const [topicId, setTopicId] = useState<string | null>(null);
  const [text, setText] = useState(initialText ?? '');
  const [shitaId, setShitaId] = useState<string>('any');
  const [consent, setConsent] = useState(true);
  const [display, setDisplay] = useState<ShutAskerDisplay>('name');
  const [displayTouched, setDisplayTouched] = useState(false);
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  // The archive's answers for the text as it was checked; a changed text is checked again.
  const [similar, setSimilar] = useState<{ text: string; matches: SimilarShut[] } | null>(null);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => (parentShutId ? subscribeShutEntry(parentShutId, setParent) : undefined), [parentShutId]);
  // A follow-up keeps the answer's tradition unless the asker picks another.
  useEffect(() => { if (parent?.shitaId) setShitaId(parent.shitaId); }, [parent?.shitaId]);

  // A sensitive topic defaults to anonymous; the asker may still choose otherwise.
  const effectiveTopic = parent ? parent.topicIds[0] : topicId;
  const sensitive = !!effectiveTopic && !!topicById(topics, effectiveTopic)?.sensitive;
  useEffect(() => {
    if (!displayTouched) setDisplay(sensitive ? 'anon' : 'name');
  }, [sensitive, displayTouched]);

  const ready = (!!parent || !!topicId || topics.length === 0) && text.trim().length >= 5 && !sending && !checking;

  /** The send button: first a look in the archive, once per text. */
  async function onSend() {
    if (!ready) return;
    const t = text.trim();
    if (parent || similar?.text === t) return send();
    setChecking(true);
    const matches = await findSimilarShut(t, topicId && topicId !== 'other' ? topicId : '');
    setChecking(false);
    setSimilar({ text: t, matches });
    if (!matches.length) return send();
    setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 100);
  }

  async function send() {
    setSending(true);
    try {
      const res = await askQuestion({
        cityId, topicId: parent ? '' : (topicId ?? 'other'), text: text.trim(), shitaId,
        askerDisplay: display, publishConsent: consent, parentShutId: parent?.id,
      });
      const due = describeDue({ status: res.status as any, dueAt: res.dueAt, waitUntil: res.status === 'waiting' ? res.dueAt : null });
      const where = parent
        ? tr('השאלה הועברה לרב שכתב את התשובה.')
        : res.deskId === KEHILA
          ? tr('השאלה הועברה לרב תורן בצוות הרבנים של קהילה.')
          : tr('השאלה הועברה לרב התורן בעיר.');
      Alert.alert(
        tr('השאלה נשלחה'),
        res.status === 'assigned'
          ? `${where} ${tr('תשובה צפויה {{due}}. תקבל התראה כשהתשובה תגיע.', { due: due ?? '' })}`
          : tr('כרגע אין רב במשמרת בנושא הזה. השאלה תועבר לרב בתחילת המשמרת הבאה, ותקבל התראה כשתגיע תשובה.'),
      );
      navigation.replace('HalachaQuestion', { questionId: res.id });
    } catch (e: any) {
      Alert.alert(tr('שגיאה'), e?.message ?? tr('לא ניתן לשלוח את השאלה'));
    } finally {
      setSending(false);
    }
  }

  if (parent === undefined) {
    return <View style={[ss.screen, { justifyContent: 'center' }]}><ActivityIndicator color={Colors.primary} /></View>;
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} style={ss.screen} contentContainerStyle={ss.content} keyboardShouldPersistTaps="handled">
        {parent ? (
          <View style={[ss.card, { borderRightWidth: 4, borderRightColor: Colors.primary }]}>
            <Text style={ss.label}>{tr('שאלת המשך על:')}</Text>
            <Text style={[ss.p, { color: Colors.text, fontWeight: '700' }]} numberOfLines={3}>{parent.question}</Text>
            <Text style={ss.p}>{tr('השאלה תגיע אל {{who}}, שכתב את התשובה.', { who: answeredBy(parent) || tr('הרב') })}</Text>
          </View>
        ) : topics.length > 0 && (
          <View style={ss.card}>
            <Text style={ss.label}>{tr('נושא השאלה *')}</Text>
            <Text style={ss.p}>{tr('הנושא קובע לאיזה רב השאלה תגיע.')}</Text>
            <View style={ss.chips}>
              {topics.map((t) => (
                <Chip key={t.id} label={t.name} active={topicId === t.id} onPress={() => setTopicId(t.id)} />
              ))}
              <Chip label={tr('אחר')} active={topicId === 'other'} onPress={() => setTopicId('other')} />
            </View>
          </View>
        )}

        <View style={ss.card}>
          <Text style={ss.label}>{parent ? tr('שאלת ההמשך *') : tr('השאלה *')}</Text>
          <TextInput
            style={[ss.input, { minHeight: 140, textAlignVertical: 'top' }]}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={3000}
            placeholder={tr('כתבו את השאלה בפירוט.')}
            placeholderTextColor={Colors.textMuted}
          />
        </View>

        {shitot.length > 0 && (
          <View style={ss.card}>
            <Text style={ss.label}>{tr('לפי איזו שיטה לענות? (לא חובה)')}</Text>
            <Text style={ss.p}>{tr('השאלה תגיע לרב הבקי בשיטה, גם אם אינו מהעיר שלך.')}</Text>
            <View style={ss.chips}>
              <Chip label={tr('לא משנה')} active={shitaId === 'any'} onPress={() => setShitaId('any')} />
              {shitot.map((x) => (
                <Chip key={x.id} label={x.name} active={shitaId === x.id} onPress={() => setShitaId(x.id)} />
              ))}
            </View>
          </View>
        )}

        <View style={ss.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={ss.label}>{tr('מסכים שהשאלה תפורסם במאגר השו"ת')}</Text>
              <Text style={ss.p}>{tr('הרב יחליט אם לפרסם, ויסיר כל פרט מזהה מנוסח השאלה.')}</Text>
            </View>
            <Switch value={consent} onValueChange={setConsent} trackColor={{ true: Colors.primaryLight, false: Colors.border }} />
          </View>
          {consent && (
            <>
              <Text style={ss.label}>{tr('איך תופיע/י בפרסום?')}</Text>
              <DisplayChoice value={display} onChange={(d) => { setDisplay(d); setDisplayTouched(true); }}
                displayName={appUser?.displayName ?? ''} cityName={homeCity?.name ?? ''} />
            </>
          )}
        </View>

        {similar && similar.text === text.trim() && similar.matches.length > 0 ? (
          <View style={[ss.card, { borderRightWidth: 4, borderRightColor: Colors.gold }]}>
            <Text style={ss.h2}>{tr('אולי השאלה כבר נענתה?')}</Text>
            <Text style={ss.p}>{tr('אלה תשובות מהמאגר שנראות כעונות על אותה שאלה. אם אחת מהן מתאימה, אפשר לקרוא אותה או לשאול עליה שאלת המשך.')}</Text>
            {similar.matches.map((m) => (
              <View key={m.id} style={st.match}>
                <TouchableOpacity onPress={() => navigation.navigate('ShutEntry', { entryId: m.id })} accessibilityRole="button">
                  <Text style={st.q} numberOfLines={3}>{m.question}</Text>
                  <Text style={[ss.p, { marginTop: 4 }]} numberOfLines={3}>{m.answer}</Text>
                  {!!m.rabbiName && <Text style={st.who}>{m.rabbiName}{m.shitaName ? ` · ${m.shitaName}` : ''}</Text>}
                </TouchableOpacity>
                <View style={{ flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' }}>
                  <TouchableOpacity style={[ss.btnGhost, { flex: 1 }]} onPress={() => navigation.navigate('ShutEntry', { entryId: m.id })}>
                    <Text style={ss.btnGhostTxt}>{tr('לתשובה המלאה')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[ss.btnGhost, { flex: 1 }]}
                    onPress={() => navigation.replace('AskQuestion', { parentShutId: m.id, text: text.trim() })}>
                    <Text style={ss.btnGhostTxt}>{tr('שאלת המשך עליה')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
            <TouchableOpacity style={[ss.btn, !ready && { opacity: 0.5 }]} onPress={send} disabled={!ready} accessibilityRole="button">
              {sending ? <ActivityIndicator color={Colors.white} /> : <Ionicons name="send" size={16} color={Colors.white} />}
              <Text style={ss.btnTxt}>{tr('אף אחת לא עונה על שאלתי – לשלוח לרב')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={[ss.btn, !ready && { opacity: 0.5 }]} onPress={onSend} disabled={!ready} accessibilityRole="button">
            {sending || checking ? <ActivityIndicator color={Colors.white} /> : <Ionicons name="send" size={16} color={Colors.white} />}
            <Text style={ss.btnTxt}>{checking ? tr('בודק אם השאלה כבר נענתה…') : tr('שליחה לרב')}</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  match: { borderWidth: 1, borderColor: Colors.border, borderRadius: 10, padding: Spacing.sm, gap: Spacing.sm },
  q: { fontSize: 15, fontWeight: '700', color: Colors.text, textAlign: 'left', lineHeight: 21 },
  who: { fontSize: 12, color: Colors.primary, fontWeight: '700', textAlign: 'left', marginTop: 4 },
});
