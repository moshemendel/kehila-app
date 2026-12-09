import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { auth } from '../services/firebase';
import { navigationRef } from '../navigation/navigationRef';
import { AppAlert as Alert } from '../components/AppAlert';
import {
  parseInviteUrl, setPendingInvite, getPendingInvite, clearPendingInvite,
  redeemInvite, inviteErrorText,
} from '../services/invites';
import { ROLE_LABELS } from '../utils/roles';
import type { UserRole } from '../types';

/**
 * Receives an invitation link and carries it through to a granted role.
 *
 *   link opened → Invite screen (preview) → [guest: sign in / register] → redeem
 *
 * Two jobs, both here because they share the pending token:
 *
 *  1. Catch `kehila://invite/<token>` — at launch (getInitialURL) or while the
 *     app is running — and open the Invite screen once the navigator is up.
 *  2. Redeem a token that was parked before sign-in, as soon as a real account
 *     exists. The sign-in detour can end in three different places (login,
 *     register, Google + the city picker), so redeeming from the screen that
 *     started it would miss two of them; doing it on "an account now exists"
 *     covers all.
 *
 * `ready` is "the splash is gone", i.e. the navigator is about to mount.
 */
export function useInviteLinks(ready: boolean) {
  const { appUser, isGuest, isDemo, refreshUser } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const redeeming = useRef(false);

  // 1. Catch links.
  useEffect(() => {
    Linking.getInitialURL().then((u) => u && setUrl(u)).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => setUrl(e.url));
    return () => sub.remove();
  }, []);

  // 2. Open the screen once the navigator exists.
  useEffect(() => {
    if (!ready || !url) return;
    const token = parseInviteUrl(url);
    setUrl(null);
    if (!token) return;
    let tries = 0;
    const go = () => {
      if (navigationRef.isReady()) navigationRef.navigate('Invite', { token });
      else if (tries++ < 30) setTimeout(go, 100);
    };
    go();
  }, [ready, url]);

  // 3. Redeem a parked token as soon as there is a real account to give it to.
  const uid = appUser?.uid;
  useEffect(() => {
    if (!uid || isGuest || isDemo || redeeming.current) return;
    let cancelled = false;
    (async () => {
      const token = await getPendingInvite();
      if (!token || cancelled) return;
      redeeming.current = true;
      try {
        const res = await redeemInvite(token);
        await clearPendingInvite();
        const fresh = auth.currentUser;
        if (fresh) await refreshUser(fresh);
        Alert.alert(
          'ברוך הבא!',
          'התפקיד הופעל בחשבון שלך: ' + res.roles.map((r) => ROLE_LABELS[r as UserRole] ?? r).join(', ')
            + '\nאזור הניהול זמין בלשונית "פרופיל".',
        );
      } catch (e: any) {
        // A dead invitation will never succeed — drop it so it cannot nag on
        // every launch. A network failure keeps it for the next attempt.
        if (String(e?.code ?? '').includes('failed-precondition')) await clearPendingInvite();
        Alert.alert('ההזמנה לא הופעלה', inviteErrorText(e));
      } finally {
        redeeming.current = false;
      }
    })();
    return () => { cancelled = true; };
  }, [uid, isGuest, isDemo]);
}

export { setPendingInvite };
