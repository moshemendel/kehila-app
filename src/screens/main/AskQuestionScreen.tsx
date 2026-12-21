import React, { useState } from 'react';
import {
  View, Text, ScrollView, TextInput, TouchableOpacity, Switch, ActivityIndicator,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { askQuestion, describeDue } from '../../services/shut';
import { ShutMinhag } from '../../types';
import { Chip, shutStyles as ss } from '../../components/ShutParts';
import { AppAlert as Alert } from '../../components/AppAlert';
import { Colors } from '../../utils/theme';
import { tr } from '../../i18n/tr';

const MINHAGIM: { key: ShutMinhag; label: string }[] = [
  { key: 'sefaradi', label: 'ספרדי' },
  { key: 'ashkenazi', label: 'אשכנזי' },
  { key: 'teimani', label: 'תימני' },
  { key: 'chabad', label: 'חב"ד' },
  { key: 'any', label: 'לא משנה' },
];

/** A new question: topic (which decides who answers), the text, the asker's minhag. */
export default function AskQuestionScreen() {
  const navigation = useNavigation<any>();
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const topics = city?.shutSettings?.topics ?? [];
  const [topicId, setTopicId] = useState<string | null>(topics.length ? null : 'other');
  const [text, setText] = useState('');
  const [minhag, setMinhag] = useState<ShutMinhag>('any');
  const [consent, setConsent] = useState(true);
  const [sending, setSending] = useState(false);

  const ready = !!topicId && text.trim().length >= 5 && !sending;

  async function send() {
    if (!ready || !topicId) return;
    setSending(true);
    try {
      const res = await askQuestion({ cityId, topicId, text: text.trim(), minhag, publishConsent: consent });
      const due = describeDue({ status: res.status as any, dueAt: res.dueAt, waitUntil: res.status === 'waiting' ? res.dueAt : null });
      Alert.alert(
        tr('השאלה נשלחה'),
        res.status === 'assigned'
          ? tr('השאלה הועברה לרב התורן. תשובה צפויה {{due}}. תקבל התראה כשהתשובה תגיע.', { due: due ?? '' })
          : tr('כרגע אין רב במשמרת בנושא הזה. השאלה תועבר לרב בתחילת המשמרת הבאה, ותקבל התראה כשתגיע תשובה.'),
      );
      navigation.replace('HalachaQuestion', { questionId: res.id });
    } catch (e: any) {
      Alert.alert(tr('שגיאה'), e?.message ?? tr('לא ניתן לשלוח את השאלה'));
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={ss.screen} contentContainerStyle={ss.content} keyboardShouldPersistTaps="handled">
        {topics.length > 0 && (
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
          <Text style={ss.label}>{tr('השאלה *')}</Text>
          <TextInput
            style={[ss.input, { minHeight: 140, textAlignVertical: 'top' }]}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={3000}
            placeholder={tr('כתבו את השאלה בפירוט. אין צורך לציין שם.')}
            placeholderTextColor={Colors.textMuted}
          />
        </View>

        <View style={ss.card}>
          <Text style={ss.label}>{tr('מנהג')}</Text>
          <View style={ss.chips}>
            {MINHAGIM.map((m) => (
              <Chip key={m.key} label={tr(m.label)} active={minhag === m.key} onPress={() => setMinhag(m.key)} />
            ))}
          </View>
        </View>

        <View style={[ss.card, { flexDirection: 'row', alignItems: 'center' }]}>
          <View style={{ flex: 1 }}>
            <Text style={ss.label}>{tr('מסכים שהשאלה תפורסם בעילום שם')}</Text>
            <Text style={ss.p}>{tr('הרב יחליט אם לפרסם, ויסיר כל פרט מזהה לפני הפרסום.')}</Text>
          </View>
          <Switch value={consent} onValueChange={setConsent} trackColor={{ true: Colors.primaryLight, false: Colors.border }} />
        </View>

        <TouchableOpacity style={[ss.btn, !ready && { opacity: 0.5 }]} onPress={send} disabled={!ready} accessibilityRole="button">
          {sending ? <ActivityIndicator color={Colors.white} /> : <Ionicons name="send" size={16} color={Colors.white} />}
          <Text style={ss.btnTxt}>{tr('שליחה לרב')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
