/**
 * Change log for the content collections.
 *
 * Every create, change and delete of a document in AUDITED_COLLECTIONS leaves
 * one entry in `auditLog`: who, when, and for a change which fields went from
 * what to what. It is written here, with Admin SDK privileges, rather than by
 * whoever made the edit — so it covers the app, the console and every script
 * alike, and nobody can forget to write it or edit it afterwards.
 *
 * WHO comes from the event's auth context, not from a field the client writes:
 * a client could leave it out, and a script would never set it. A script shows
 * as a service account, which is itself the useful answer ("not a person").
 *
 * DELETES keep the whole document. That is the point of the log: the day a
 * batch of records turns out to have been emptied or deleted, the previous
 * content is still here to restore from.
 *
 * `createdAt` is stamped on creation when the writer did not set one. It is
 * ignored by the diff, as are the sync stamp and the translations the app
 * regenerates, which are noise rather than a decision somebody made.
 */

import { onDocumentWrittenWithAuthContext } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import * as admin from 'firebase-admin';
import { FieldValue, GeoPoint, Timestamp } from 'firebase-admin/firestore';

const FIRESTORE_REGION = 'me-west1';
const REGION = 'europe-west1';

export const AUDITED_COLLECTIONS = [
  'businesses', 'synagogues', 'mikvaot', 'halls', 'events', 'cemeteries', 'gemachs', 'areas', 'cities',
] as const;
type Audited = (typeof AUDITED_COLLECTIONS)[number];

/** Written by the system on every edit: a change that touches only these is not an edit. */
const IGNORED = new Set(['syncedAt', 'updatedAt', 'createdAt', 'createdBy', 'translations']);

/** One value is cut at this many characters of JSON, so no entry can approach the 1 MiB document limit. */
const MAX_VALUE_CHARS = 3000;
const MAX_CHANGES = 60;
/** Entries are kept this long. */
const KEEP_DAYS = 400;

const db = () => admin.firestore();

/** Firestore values as plain JSON: timestamps as ISO text, nothing too long. */
function plain(v: unknown): unknown {
  if (v === undefined) return null;
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (v instanceof GeoPoint) return { lat: v.latitude, lng: v.longitude };
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') {
    const ref = (v as { path?: unknown }).path;
    if (typeof ref === 'string') return ref;
    return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, plain(x)]));
  }
  return v;
}

function capped(v: unknown): unknown {
  const p = plain(v);
  const text = JSON.stringify(p) ?? '';
  return text.length > MAX_VALUE_CHARS ? { truncated: true, chars: text.length, start: text.slice(0, 500) } : p;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(plain(a)) === JSON.stringify(plain(b));
}

function diff(before: Record<string, unknown>, after: Record<string, unknown>) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !IGNORED.has(k));
  return keys
    .filter((k) => !same(before[k], after[k]))
    .map((field) => ({ field, from: capped(before[field]), to: capped(after[field]) }));
}

function snapshot(data: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(data).filter(([k]) => !IGNORED.has(k)).map(([k, v]) => [k, capped(v)]));
}

const names = new Map<string, string>();
async function actorName(uid: string): Promise<string> {
  const known = names.get(uid);
  if (known) return known;
  const snap = await db().collection('users').doc(uid).get().catch(() => undefined);
  const d = snap?.data();
  const name = String(d?.displayName || d?.email || uid);
  names.set(uid, name);
  return name;
}

function auditor(collection: Audited) {
  return onDocumentWrittenWithAuthContext(
    { document: `${collection}/{docId}`, region: FIRESTORE_REGION, retry: true },
    async (event) => {
      const docId = event.params.docId;
      const beforeSnap = event.data?.before;
      const afterSnap = event.data?.after;
      const before = beforeSnap?.exists ? (beforeSnap.data() as Record<string, unknown>) : undefined;
      const after = afterSnap?.exists ? (afterSnap.data() as Record<string, unknown>) : undefined;

      const action = !before && after ? 'create' : before && !after ? 'delete' : 'update';
      const changes = action === 'update' ? diff(before!, after!) : [];
      if (action === 'update' && changes.length === 0) return;

      const authId = event.authType === 'unauthenticated' || event.authType === 'unknown' ? undefined : event.authId;
      const isPerson = event.authType === 'api_key' && !!authId;
      const actor = {
        type: event.authType,
        id: authId ?? null,
        name: isPerson ? await actorName(authId!) : event.authType === 'api_key' ? String(authId ?? '') : 'סקריפט / שרת',
      };

      const data = (after ?? before)!;
      const entry = {
        collection,
        docId,
        cityId: typeof data.cityId === 'string' ? data.cityId : (collection === 'cities' ? docId : null),
        label: String(data.name ?? data.title ?? data.displayName ?? docId).slice(0, 120),
        action,
        actor,
        at: FieldValue.serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + KEEP_DAYS * 86_400_000),
        changes: changes.slice(0, MAX_CHANGES),
        changedFields: changes.map((c) => c.field).slice(0, 200),
        // The whole record at the moment of deletion; also kept on creation, to see what was entered.
        snapshot: action === 'update' ? null : snapshot(data),
      };

      // The event id makes a retried delivery write the same entry once.
      await db().collection('auditLog').doc(event.id).create(entry).catch((e: { code?: number }) => {
        if (e?.code === 6 /* ALREADY_EXISTS */) return;
        throw e;
      });

      if (action === 'create' && after && after.createdAt === undefined) {
        await afterSnap!.ref
          .update({ createdAt: FieldValue.serverTimestamp(), createdBy: authId ?? null })
          .catch((e: { code?: number }) => { if (e?.code !== 5 /* NOT_FOUND */) throw e; });
      }
    },
  );
}

export const auditBusinesses = auditor('businesses');
export const auditSynagogues = auditor('synagogues');
export const auditMikvaot = auditor('mikvaot');
export const auditHalls = auditor('halls');
export const auditEvents = auditor('events');
export const auditCemeteries = auditor('cemeteries');
export const auditGemachs = auditor('gemachs');
export const auditAreas = auditor('areas');
export const auditCities = auditor('cities');

/** Entries older than KEEP_DAYS go. Firestore's own TTL policy would do the same; this needs no console setup. */
export const pruneAuditLog = onSchedule({ schedule: 'every day 04:00', region: REGION, timeZone: 'Asia/Jerusalem' }, async () => {
  const old = await db().collection('auditLog').where('expiresAt', '<', Timestamp.now()).limit(400).get();
  if (old.empty) return;
  const batch = db().batch();
  old.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  logger.info(`auditLog: pruned ${old.size}`);
});
