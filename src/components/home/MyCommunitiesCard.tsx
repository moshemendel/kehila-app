/**
 * The communities this account belongs to, with what is open in each. A press on
 * a row opens that synagogue's page, where the charges are paid.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../context/AuthContext';
import { useCommunitySynagogues } from '../../hooks/useCommunitySynagogues';
import { watchCharges, watchMembership } from '../../services/community';
import type { Charge, MemberStatus, Synagogue } from '../../types';
import { chargesTotal, isOutstanding, shekels } from '../../utils/charges';
import { Colors } from '../../utils/theme';
import { tr } from '../../i18n/tr';
import HomeCardShell, { HomeCardRow } from './HomeCardShell';

type Standing = { status: MemberStatus | null; owed: number };

export default function MyCommunitiesCard() {
  const { firebaseUser, isGuest, isDemo } = useAuth();
  const navigation = useNavigation<any>();
  const uid = !isGuest && !isDemo ? firebaseUser?.uid : undefined;
  const synagogues = useCommunitySynagogues(!!uid);
  const [standing, setStanding] = useState<Record<string, Standing>>({});
  const report = useCallback((id: string, next: Standing) =>
    setStanding((all) => ({ ...all, [id]: next })), []);

  if (!uid) return null;

  const mine = synagogues.filter((s) => ['active', 'pending'].includes(standing[s.id]?.status ?? ''));
  const total = mine.reduce((sum, s) => sum + standing[s.id].owed, 0);
  const open = (s: Synagogue) => navigation.navigate('SynagogueDetail', { synagogueId: s.id });

  return (
    <>
      {synagogues.map((s) => <Watch key={`${uid}-${s.id}`} synId={s.id} uid={uid} report={report} />)}
      {mine.length > 0 && (
        <HomeCardShell color={Colors.primary} onPress={() => open(mine[0])} onLongPress={() => open(mine[0])}
          caption={mine.length > 1 && total > 0 ? `${tr("הקהילות שלי")} · ${tr("סה״כ פתוח")} ${shekels(total)}` : tr("הקהילות שלי")}>
          {mine.map((s) => {
            const { status, owed } = standing[s.id];
            const waiting = status === 'pending';
            return (
              <HomeCardRow key={s.id} color={Colors.primary} title={s.name}
                time={waiting ? '…' : owed > 0 ? shekels(owed) : '✓'}
                detail={waiting ? tr("ממתין לאישור הגבאי") : owed > 0 ? tr("פתוח לתשלום") : tr("אין חיובים פתוחים")}
                onPress={() => open(s)} onLongPress={() => open(s)} />
            );
          })}
        </HomeCardShell>
      )}
    </>
  );
}

/** Listens to one synagogue for this account; draws nothing. */
function Watch({ synId, uid, report }: { synId: string; uid: string; report: (id: string, s: Standing) => void }) {
  const [status, setStatus] = useState<MemberStatus | null>(null);
  const [charges, setCharges] = useState<Charge[]>([]);

  useEffect(() => watchMembership(synId, uid, (m) => setStatus(m?.status ?? null)), [synId, uid]);
  useEffect(() => {
    if (status !== 'active') { setCharges([]); return; }
    return watchCharges(synId, uid, setCharges);
  }, [synId, uid, status]);
  // What was reported as paid is no longer the member's to pay.
  useEffect(() => {
    report(synId, { status, owed: chargesTotal(charges.filter((c) => isOutstanding(c) && c.status === 'open')) });
  }, [synId, status, charges, report]);

  return null;
}
