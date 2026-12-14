/**
 * A community admin's way into management from the home screen, with the number
 * of join requests waiting. Nobody else sees it.
 */
import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useFavorites } from '../../context/FavoritesContext';
import { useSynagoguesFeed } from '../../context/SynagoguesContext';
import { isCommunityAdmin, watchMembers } from '../../services/community';
import type { Synagogue } from '../../types';
import { Colors } from '../../utils/theme';
import HomeCardShell, { homeCardText } from './HomeCardShell';

export default function CommunityAdminCard() {
  const { firebaseUser, appUser, isGuest, isDemo } = useAuth();
  const { synagogues } = useSynagoguesFeed();
  const { isFavorite } = useFavorites();
  const [mine, setMine] = useState<Synagogue[]>([]);
  const uid = !isGuest && !isDemo ? firebaseUser?.uid : undefined;

  // Only the list of admins says who they are, and it is read one synagogue at a
  // time, so ask just about the ones this account manages or has starred.
  const candidates = uid
    ? synagogues.filter((s) => s.communityEnabled && (appUser?.managedSynagogueIds?.includes(s.id) || isFavorite(s.id)))
    : [];
  const key = candidates.map((s) => s.id).join();

  useEffect(() => {
    let live = true;
    Promise.all(candidates.map(async (s) => (await isCommunityAdmin(s.id, uid!) ? s : null)))
      .then((list) => { if (live) setMine(list.filter((s): s is Synagogue => !!s)); });
    return () => { live = false; };
  // `key` stands for `candidates`, which is a new array on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, key]);

  return <>{mine.map((s) => <Card key={s.id} syn={s} />)}</>;
}

function Card({ syn }: { syn: Synagogue }) {
  const navigation = useNavigation<any>();
  const [waiting, setWaiting] = useState(0);

  useEffect(() => watchMembers(
    syn.id,
    (list) => setWaiting(list.filter((m) => m.status === 'pending').length),
    () => setWaiting(0),
  ), [syn.id]);

  const open = () => navigation.navigate('ManageCommunity', { synagogueId: syn.id });

  return (
    <HomeCardShell color={Colors.primary} caption="ניהול הקהילה" onPress={open} onLongPress={open}>
      <Text style={[homeCardText.big, { color: Colors.text }]}>{syn.name}</Text>
      <Text style={homeCardText.detail}>
        {waiting === 0 ? 'שליחת הודעה וניהול חברים' : waiting === 1 ? 'בקשת הצטרפות אחת ממתינה' : `${waiting} בקשות הצטרפות ממתינות`}
      </Text>
    </HomeCardShell>
  );
}
