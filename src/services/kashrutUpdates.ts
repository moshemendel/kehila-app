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

// What residents are told: whether the certificate is there now. One wording for
// the push and the in-app feed; the console and the server keep the same one.
type FormattableUpdate = Pick<KashrutUpdate, 'direction' | 'certType' | 'tags'>;

export const KASHRUT_PUSH_TITLE = 'עדכון כשרות';

export function formatKashrutUpdate(u: FormattableUpdate, t: typeof tr = tr): string {
  if (u.certType === 'local_rabbanut') {
    if (u.tags.includes('מהדרין')) return t("כשרות הרבנות היא כעת מהדרין");
    if (u.tags.includes('רגיל'))   return t("כשרות הרבנות היא כעת רגילה, לא מהדרין");
    return u.direction === 'down' ? t("הוסרה כשרות הרבנות") : t("כשרות הרבנות בתוקף");
  }
  const tag = u.tags.map((x) => t(x)).join(' · ');
  return u.direction === 'down' ? t("הוסרה כשרות {{tag}}", { tag }) : t("נוספה כשרות {{tag}}", { tag });
}

const hebrew = ((key: string, v: Record<string, string> = {}) =>
  key.replace(/\{\{(\w+)\}\}/g, (_, n) => v[n])) as typeof tr;

// One notification per publish: certificates leaving together are named in one
// sentence, so a resident is not pinged once per certificate.
export function kashrutPushBody(businessName: string, changes: (FormattableUpdate & { note?: string })[]): string {
  const removed = (c: (FormattableUpdate & { note?: string })) => c.direction === 'down' && !c.tags.includes('רגיל');
  const gone = changes.filter(removed);
  const parts = changes.filter((c) => gone.length < 2 || !removed(c)).map((c) => formatKashrutUpdate(c, hebrew));
  if (gone.length > 1) {
    const names = [...gone]
      .sort((a, b) => Number(b.certType === 'local_rabbanut') - Number(a.certType === 'local_rabbanut'))
      .map((c) => (c.certType === 'local_rabbanut' ? 'הרבנות' : c.tags.join(' · ')));
    parts.unshift(`הוסרה כשרות ${names.slice(0, -1).join(', ')} ו${names[names.length - 1]}`);
  }
  const notes = [...new Set(changes.map((c) => c.note).filter(Boolean))];
  return `${businessName}: ${[...parts, ...notes].join('. ')}`;
}
