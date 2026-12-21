import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCity } from '../../hooks/useCity';
import { subscribeCityQuestions } from '../../services/shut';
import { HalachaQuestion } from '../../types';
import { QuestionRow, Chip, EmptyNote, shutStyles as ss } from '../../components/ShutParts';
import { Colors } from '../../utils/theme';
import { tr } from '../../i18n/tr';

type Tab = 'mine' | 'open' | 'answered';

/**
 * The rabbis' inbox: what is assigned to me, everything still open in the city
 * (to take or pass on), and what was answered. Pushes bring a rabbi straight to
 * a question; this is where they find the rest.
 */
export default function ShutInboxScreen() {
  const navigation = useNavigation<any>();
  const { appUser } = useAuth();
  // The rules admit a rabbi by the account's home city, so the inbox is that city's.
  const cityId = appUser?.homeCityId ?? '';
  const { city } = useCity(cityId);
  const myRabbiId = appUser?.halachaRabbiIds?.[0];
  const [all, setAll] = useState<HalachaQuestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(myRabbiId ? 'mine' : 'open');

  useEffect(() => {
    if (!cityId) return;
    return subscribeCityQuestions(cityId, setAll, (e) => setError(e.message));
  }, [cityId]);

  const lists = useMemo(() => {
    const qs = all ?? [];
    const open = qs.filter((q) => q.status !== 'answered')
      // Oldest first: the one waiting longest is the next to answer.
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return {
      mine: open.filter((q) => q.assignedRabbiId === myRabbiId),
      open,
      answered: qs.filter((q) => q.status === 'answered'),
    };
  }, [all, myRabbiId]);

  const shown = lists[tab];

  return (
    <ScrollView style={ss.screen} contentContainerStyle={ss.content}>
      <View style={ss.chips}>
        {!!myRabbiId && (
          <Chip label={tr('אצלי ({{n}})', { n: lists.mine.length })} active={tab === 'mine'} onPress={() => setTab('mine')} />
        )}
        <Chip label={tr('פתוחות ({{n}})', { n: lists.open.length })} active={tab === 'open'} onPress={() => setTab('open')} />
        <Chip label={tr('נענו')} active={tab === 'answered'} onPress={() => setTab('answered')} />
      </View>

      {error && <Text style={[ss.p, { color: Colors.danger }]}>{error}</Text>}
      {all === null && !error
        ? <ActivityIndicator color={Colors.primary} />
        : shown.length === 0
          ? <EmptyNote icon="checkmark-done-outline" text={tab === 'answered' ? tr('עוד אין שאלות שנענו.') : tr('אין שאלות פתוחות.')} />
          : shown.map((q) => (
            <QuestionRow key={q.id} q={q} settings={city?.shutSettings} rabbis={city?.halachaRabbis}
              showAssignee={tab !== 'mine'}
              onPress={() => navigation.navigate('HalachaQuestion', { questionId: q.id })} />
          ))}
    </ScrollView>
  );
}
