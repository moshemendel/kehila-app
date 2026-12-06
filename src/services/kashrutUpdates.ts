/**
 * Kashrut-update feed — a dedicated collection (separate from community events)
 * so kashrut changes get their own surface and don't mix with general alerts.
 *
 * Path: kashrutUpdates/{id}
 *
 * TTL: each document gets an `expiresAt` field (30 days).
 * Enable the Firestore TTL policy on this field in the Firebase console:
 *   Firestore → Indexes → TTL → Add policy → Collection: kashrutUpdates, Field: expiresAt
 */

import {
  collection, addDoc, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import { KashrutUpdate } from '../types';
import { tr } from '../i18n/tr';

const COL = 'kashrutUpdates';

/** Kashrut alerts expire after 30 days — old news doesn't linger forever. */
const TTL_DAYS = 30;

export async function createKashrutUpdate(
  data: Omit<KashrutUpdate, 'id' | 'createdAt' | 'expiresAt'>,
): Promise<string> {
  const expiresAt = Timestamp.fromDate(
    new Date(Date.now() + TTL_DAYS * 24 * 60 * 60 * 1000),
  );
  // Firestore rejects undefined values — strip optional fields that weren't set
  const payload: Record<string, any> = { createdAt: serverTimestamp(), expiresAt };
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) payload[k] = v;
  }
  const ref = await addDoc(collection(db, COL), payload);
  return ref.id;
}

// Shared phrasing so the push notification and the in-app feed (KashrutUpdatesScreen)
// describe the same change the same way.
type FormattableUpdate = Pick<KashrutUpdate, 'direction' | 'certType' | 'tags'>;

export function formatKashrutUpdateTitle(u: FormattableUpdate): string {
  const down = u.direction === 'down';
  if (u.certType === 'local_rabbanut') return down ? tr("שינוי כשרות רבנות") : tr("שדרוג כשרות רבנות");
  if (u.certType === 'badatz')         return down ? tr("הסרת בד\"ץ")         : tr("הוספת בד\"ץ");
  return down ? tr("ירידת כשרות") : tr("שדרוג כשרות");
}

export function formatKashrutUpdateDetail(u: FormattableUpdate): string {
  const tag = u.tags.map((x) => tr(x)).join(' · ');
  if (u.certType === 'local_rabbanut') {
    return u.direction === 'up' ? tr("שודרגה ל{{tag}}", { tag }) : tr("שונתה ל{{tag}}", { tag });
  }
  if (u.certType === 'badatz') {
    return u.direction === 'up' ? tr("נוסף: {{tag}}", { tag }) : tr("הוסר: {{tag}}", { tag });
  }
  return (u.direction === 'down' ? tr("הוסרה כשרות: ") : tr("נוספה כשרות: ")) + tag;
}
