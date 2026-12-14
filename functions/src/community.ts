/**
 * Messages from a synagogue's community admins to its members.
 *
 * Clients cannot write `messages` or read `pushTokens`, so the check of who may
 * send, the recipient list and the push all happen here.
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { isShabbatOrYomTov } from './quietTime';

const REGION = 'europe-west1';
const DAILY_LIMIT = 5;

type Push = (uids: string[], title: string, body: string, data: Record<string, unknown>) => Promise<number>;

export const communityMessageFunction = (push: Push) => onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'יש להתחבר.');

  const { synagogueId, title, body, memberIds } = (request.data ?? {}) as {
    synagogueId?: unknown; title?: unknown; body?: unknown; memberIds?: unknown;
  };
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim().length <= max ? v.trim() : '');
  const cleanTitle = text(title, 60);
  const cleanBody = text(body, 500);
  if (typeof synagogueId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(synagogueId) || !cleanTitle || !cleanBody) {
    throw new HttpsError('invalid-argument', 'חסרים כותרת או תוכן, או שהם ארוכים מדי.');
  }
  if (memberIds !== undefined && memberIds !== null
      && !(Array.isArray(memberIds) && memberIds.every((m) => typeof m === 'string'))) {
    throw new HttpsError('invalid-argument', 'רשימת נמענים לא תקינה.');
  }

  const synRef = admin.firestore().collection('synagogues').doc(synagogueId);
  const [syn, access] = await Promise.all([synRef.get(), synRef.collection('private').doc('community').get()]);
  if (syn.data()?.communityEnabled !== true || !(access.data()?.adminUids ?? []).includes(uid)) {
    throw new HttpsError('permission-denied', 'אין הרשאה לשלוח לקהילה הזו.');
  }
  if (isShabbatOrYomTov()) {
    throw new HttpsError('failed-precondition', 'לא שולחים הודעות בשבת ובחג.');
  }

  const sentToday = await synRef.collection('messages')
    .where('createdAt', '>', Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000)).count().get();
  if (sentToday.data().count >= DAILY_LIMIT) {
    throw new HttpsError('resource-exhausted', `אפשר לשלוח עד ${DAILY_LIMIT} הודעות ביממה.`);
  }

  // Recipients come from the member list, never from the caller: the ids only
  // narrow it. Members typed in by hand have no account to deliver to.
  const active = await synRef.collection('members').where('status', '==', 'active').get();
  const wanted = Array.isArray(memberIds) ? new Set(memberIds as string[]) : null;
  const recipientUids = active.docs
    .filter((d) => !wanted || wanted.has(d.id))
    .map((d) => d.data().uid as string | null)
    .filter((u): u is string => !!u);
  if (recipientUids.length === 0) {
    throw new HttpsError('failed-precondition', 'אין בין הנמענים מתפללים עם האפליקציה.');
  }

  await synRef.collection('messages').add({
    title: cleanTitle, body: cleanBody, recipientUids, createdBy: uid,
    createdAt: FieldValue.serverTimestamp(),
  });
  const devices = await push(recipientUids, `${syn.data()?.name ?? 'בית הכנסת'}: ${cleanTitle}`, cleanBody,
    { screen: 'SynagogueDetail', params: { synagogueId } });
  return { recipients: recipientUids.length, devices };
});
