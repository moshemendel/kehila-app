import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCityId } from '../../hooks/useCityId';
import { useCity } from '../../hooks/useCity';
import { subscribeMyQuestions } from '../../services/shut';
import { readsShutQuestionsIn } from '../../utils/roles';
import { HalachaQuestion } from '../../types';
import { QuestionRow, EmptyNote, shutStyles as ss } from '../../components/ShutParts';
import { Colors } from '../../utils/theme';
import { AppAlert as Alert } from '../../components/AppAlert';
import { tr } from '../../i18n/tr';

/**
 * The שו"ת section: ask the city's rabbis, and follow your own questions.
 * The published, searchable archive joins this screen in phase 2.
 */
export default function ShutScreen() {
  const navigation = useNavigation<any>();
  const { appUser, isGuest } = useAuth();
  const cityId = useCityId();
  const { city } = useCity(cityId);
  const settings = city?.shutSettings;
  const [mine, setMine] = useState<HalachaQuestion[] | null>(null);

  useEffect(() => {
    if (!appUser?.uid || isGuest) { setMine([]); return; }
    return subscribeMyQuestions(appUser.uid, setMine);
  }, [appUser?.uid, isGuest]);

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

  return (
    <ScrollView style={ss.screen} contentContainerStyle={ss.content}>
      <View style={ss.card}>
        <Text style={ss.h2}>{tr('שאלו את הרב')}</Text>
        <Text style={ss.p}>
          {fallbackName
            ? tr('מערכת ההלכה של העיר בראשות {{name}}. השאלה מגיעה לרב התורן בנושא, והתשובה תגיע אליך בהתראה.', { name: fallbackName })
            : tr('מערכת ההלכה של העיר. השאלה מגיעה לרב התורן בנושא, והתשובה תגיע אליך בהתראה.')}
        </Text>
        <TouchableOpacity style={ss.btn} onPress={ask} accessibilityRole="button" disabled={!settings?.enabled}>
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

      {!isGuest && !!appUser && (
        <>
          <Text style={ss.h2}>{tr('השאלות שלי')}</Text>
          {mine === null ? null : mine.length === 0
            ? <EmptyNote icon="chatbubbles-outline" text={tr('עוד לא שלחת שאלות.')} />
            : mine.map((q) => (
              <QuestionRow key={q.id} q={q} settings={settings} unread={q.askerUnread}
                onPress={() => navigation.navigate('HalachaQuestion', { questionId: q.id })} />
            ))}
        </>
      )}
    </ScrollView>
  );
}
