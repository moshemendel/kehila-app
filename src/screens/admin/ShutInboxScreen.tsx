import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCity } from '../../hooks/useCity';
import { useShutConfig } from '../../hooks/useShutConfig';
import { KEHILA, myShutDesks, subscribeDeskQuestions } from '../../services/shut';
import { readsShutQuestionsIn } from '../../utils/roles';
import { HalachaQuestion } from '../../types';
import { QuestionRow, Chip, EmptyNote, shutStyles as ss } from '../../components/ShutParts';
import { Colors } from '../../utils/theme';
import { tr } from '../../i18n/tr';

type Tab = 'mine' | 'open' | 'answered';

/**
 * The rabbis' inbox for one desk: the account's city, or קהילה's national
 * team (an account may answer at both, and picks). What is assigned to me,
 * everything still open at the desk (to take or pass on), and what was
 * answered. Pushes bring a rabbi straight to a question; this is where they
 * find the rest.
 */
export default function ShutInboxScreen() {
  const navigation = useNavigation<any>();
  const { appUser } = useAuth();
  const cfg = useShutConfig();
  const desks = myShutDesks(appUser, readsShutQuestionsIn(appUser, appUser?.homeCityId ?? ''));
  const [deskId, setDeskId] = useState(desks[0]?.deskId ?? '');
  const desk = desks.find((d) => d.deskId === deskId);
  const myRabbiId = desk?.rabbiId;
  const { city } = useCity(appUser?.homeCityId ?? '');
  const rabbis = deskId === KEHILA ? cfg?.kehilaRabbis : city?.halachaRabbis;
  const [all, setAll] = useState<HalachaQuestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(myRabbiId ? 'mine' : 'open');

  useEffect(() => {
    if (!deskId) return;
    setAll(null); setError(null);
    return subscribeDeskQuestions(deskId, setAll, (e) => setError(e.message));
  }, [deskId]);
  useEffect(() => { if (!myRabbiId && tab === 'mine') setTab('open'); }, [myRabbiId]);

  const lists = useMemo(() => {
    const qs = all ?? [];
    // Open here = held by this desk now; one that moved on is listed with the answered.
    const open = qs.filter((q) => q.status !== 'answered' && q.deskId === deskId)
      // Oldest first: the one waiting longest is the next to answer.
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return {
      mine: open.filter((q) => q.assignedRabbiId === myRabbiId),
      open,
      answered: qs.filter((q) => q.status === 'answered' || q.deskId !== deskId),
    };
  }, [all, myRabbiId, deskId]);

  const shown = lists[tab];
  const deskName = (id: string) => (id === KEHILA ? tr('צוות קהילה') : city?.name ?? tr('העיר'));
  const movedNote = (q: HalachaQuestion) => (q.deskId && q.deskId !== deskId
    ? (q.deskId === KEHILA ? tr('עברה לצוות הרבנים של קהילה') : tr('עברה לרבני העיר'))
    : undefined);

  if (!desks.length) {
    return <View style={[ss.screen, ss.content]}><Text style={ss.p}>{tr('החשבון שלך אינו מקושר לרב במדור השו"ת.')}</Text></View>;
  }

  return (
    <ScrollView style={ss.screen} contentContainerStyle={ss.content}>
      {desks.length > 1 && (
        <View style={ss.chips}>
          {desks.map((d) => (
            <Chip key={d.deskId} label={deskName(d.deskId)} active={deskId === d.deskId}
              onPress={() => setDeskId(d.deskId)} color={Colors.gold} />
          ))}
        </View>
      )}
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
            <QuestionRow key={q.id} q={q} topics={cfg?.topics} rabbis={rabbis}
              showAssignee={tab === 'open'} note={tab === 'answered' ? movedNote(q) : undefined}
              onPress={() => navigation.navigate('HalachaQuestion', { questionId: q.id })} />
          ))}
    </ScrollView>
  );
}
