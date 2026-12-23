/**
 * Cloud Functions for kehila-app.
 *
 * These exist because push notifications have to be sent by something that can
 * read the `pushTokens` collection. That collection is admin-read-only on
 * purpose — exposing device tokens to clients would let any signed-in user (or
 * guest) spam every device in the city. So a regular user filing a report
 * cannot notify anyone from the client: the read is denied and the send
 * silently no-ops.
 *
 * Running the lookup here, with Admin SDK privileges, is the only way to notify
 * managers about user-submitted content without weakening that rule.
 */

import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import * as admin from 'firebase-admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { DECEASED_SOURCES, syncDeceasedSource } from './deceasedSync';
import { createHash } from 'crypto';
import { activeKeys, Cert, KASHRUT_PUSH_TITLE, pushBody, transitions, updateText } from './kashrutDetect';
import { communityMessageFunction } from './community';
import { shutFunctions } from './shut';
export * from './auditLog';
// Home Front Command polling is off until the screen alerts launch: it runs
// almost continuously and is billed for it. To turn on, restore this line and
// deploy functions:pollOrefAlerts.
// export * from './orefAlerts';
import { PUSH_LANGS, PushTemplate, renderPush } from './pushText';

admin.initializeApp();
const db = admin.firestore();

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const REGION = 'europe-west1';
/**
 * Where the (default) database lives. A Firestore trigger has to run in the
 * database's own region, so every onDocument* trigger uses this rather than
 * REGION. The report triggers were declared in europe-west1 and never
 * deployed for exactly that reason.
 */
const FIRESTORE_REGION = 'me-west1';

// ── Types mirrored from src/types/index.ts ──────────────────────────────────

type ReportEntityType = 'synagogue' | 'business' | 'mikveh' | 'event' | 'gemach';

interface ContentReport {
  cityId: string;
  entityType: ReportEntityType;
  entityId: string;
  entityName: string;
  reason: string;
  details?: string;
}

const REASON_LABELS: Record<string, string> = {
  wrong_hours: 'שעות לא נכונות',
  wrong_contact: 'טלפון / איש קשר',
  wrong_location: 'מיקום או כתובת',
  closed: 'המקום סגור / לא פעיל',
  wrong_details: 'פרטים שגויים',
  other: 'דיווח כללי',
};

const ENTITY_LABELS: Record<ReportEntityType, string> = {
  synagogue: 'בית כנסת',
  business: 'בית עסק',
  mikveh: 'מקווה',
  event: 'אירוע',
  gemach: 'גמ"ח',
};

// ── Recipient resolution ────────────────────────────────────────────────────

interface UserDoc {
  uid?: string;
  role?: string;
  roles?: string[];
  homeCityId?: string;
  managedSynagogueIds?: string[];
  managedRestaurantIds?: string[];
}

const rolesOf = (u: UserDoc): string[] => u.roles ?? (u.role ? [u.role] : []);

/**
 * Everyone who can act on this report: city admins, plus whoever manages the
 * specific item. Deliberately mirrors the `contentReports` read rule in
 * firestore.rules — if that changes, change this too.
 */
async function recipientUids(report: ContentReport): Promise<string[]> {
  const snap = await db.collection('users').where('homeCityId', '==', report.cityId).get();
  const uids = new Set<string>();

  snap.forEach((docSnap) => {
    const u = docSnap.data() as UserDoc;
    const roles = rolesOf(u);
    const uid = u.uid ?? docSnap.id;

    // City-level admins see everything in their city.
    if (roles.includes('city_admin')) {
      uids.add(uid);
      return;
    }

    const manages =
      (report.entityType === 'synagogue' &&
        roles.includes('gabbai') &&
        (u.managedSynagogueIds ?? []).includes(report.entityId)) ||
      (report.entityType === 'business' &&
        ((roles.includes('business_manager') &&
          (u.managedRestaurantIds ?? []).includes(report.entityId)) ||
          roles.includes('kosher_manager'))) ||
      (report.entityType === 'mikveh' && roles.includes('mikveh_manager')) ||
      (report.entityType === 'event' && roles.includes('event_manager'));

    if (manages) uids.add(uid);
  });

  // super_admin / dev are not city-scoped, so they aren't in the query above.
  const supers = await db
    .collection('users')
    .where('role', 'in', ['super_admin', 'dev'])
    .get();
  supers.forEach((d) => uids.add((d.data() as UserDoc).uid ?? d.id));

  return [...uids];
}

// ── Sending ─────────────────────────────────────────────────────────────────

interface TokenEntry {
  docId: string;
  token: string;
  /** The app's language on that device; absent on versions that did not record it. */
  lang?: string;
}

async function tokensForUids(uids: string[]): Promise<TokenEntry[]> {
  if (uids.length === 0) return [];
  // Only the recipients' own devices, in chunks of 30 (the `in` limit). This
  // used to read the whole collection, which is every device in every city —
  // one read per installed app on each report.
  //
  // By uid, not by the token's cityId: super_admin and dev receive every
  // city's reports, but their device is registered under whichever city they
  // happen to be browsing, so a cityId filter would silently drop them.
  const unique = [...new Set(uids)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) chunks.push(unique.slice(i, i + 30));
  const snaps = await Promise.all(
    chunks.map((c) => db.collection('pushTokens').where('uid', 'in', c).get()),
  );
  const out: TokenEntry[] = [];
  snaps.forEach((snap) => snap.forEach((d) => {
    const data = d.data() as { token?: string };
    if (data.token) out.push({ docId: d.id, token: data.token });
  }));
  return out;
}

async function sendExpoPush(
  entries: TokenEntry[],
  title: string,
  body: string,
  data: Record<string, unknown>,
  channelId?: string,
): Promise<{ ok: number; failReasons: string[] }> {
  let ok = 0;
  const failReasons: string[] = [];
  // Expo accepts up to 100 messages per request.
  for (let i = 0; i < entries.length; i += 100) {
    const chunk = entries.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(
        chunk.map(({ token }) => ({
          to: token, title, body, data, sound: 'default',
          ...(channelId ? { channelId } : {}),
        })),
      ),
    });
    const json = (await res.json().catch(() => null)) as {
      data?: { status: string; details?: { error?: string } }[];
    } | null;

    // Prune tokens for uninstalled apps, same cleanup the client does.
    await Promise.all(
      (json?.data ?? []).map(async (ticket, idx) => {
        if (ticket.status === 'ok') ok++;
        else failReasons.push(ticket.details?.error ?? 'UnknownError');
        if (ticket.status !== 'ok' && ticket.details?.error === 'DeviceNotRegistered') {
          const docId = chunk[idx]?.docId;
          if (docId) await db.collection('pushTokens').doc(docId).delete().catch(() => undefined);
        }
      }),
    );
  }
  return { ok, failReasons };
}

export const sendCommunityMessage = communityMessageFunction(async (uids, title, body, data) =>
  (await sendExpoPush(await tokensForUids(uids), title, body, data)).ok);

// The שו"ת section: asking, answering, routing by topic and shift (shut.ts).
const shut = shutFunctions(async (uids, title, body, data) =>
  (await sendExpoPush(await tokensForUids(uids), title, body, data)).ok);
export const { askHalachaQuestion, halachaQuestionAction, shutTick } = shut;

export const onCommunityJoinRequest = onDocumentCreated(
  { document: 'synagogues/{synId}/members/{memberId}', region: FIRESTORE_REGION },
  async (event) => {
    if (event.data?.data().status !== 'pending') return;
    const synRef = db.collection('synagogues').doc(event.params.synId);
    const [syn, access] = await Promise.all([synRef.get(), synRef.collection('private').doc('community').get()]);
    // No name on the lock screen: who belongs to a shul is private.
    await sendExpoPush(
      await tokensForUids(access.data()?.adminUids ?? []),
      `${syn.data()?.name ?? 'בית הכנסת'}: בקשת הצטרפות חדשה`,
      'ממתינה לאישור שלך',
      { screen: 'ManageCommunity', params: { synagogueId: event.params.synId } },
    );
  },
);

/** The gabbai approved the request: the member is told. A refusal is left unannounced. */
export const onCommunityMemberApproved = onDocumentUpdated(
  { document: 'synagogues/{synId}/members/{memberId}', region: FIRESTORE_REGION },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (before?.status !== 'pending' || after?.status !== 'active' || !after.uid) return;
    const syn = await db.collection('synagogues').doc(event.params.synId).get();
    await sendExpoPush(
      await tokensForUids([after.uid]),
      `${syn.data()?.name ?? 'בית הכנסת'}: ההצטרפות אושרה`,
      'ברוכים הבאים לקהילה',
      { screen: 'SynagogueDetail', params: { synagogueId: event.params.synId } },
    );
  },
);

// ── Trigger ─────────────────────────────────────────────────────────────────

export const onContentReportCreated = onDocumentCreated(
  { document: 'contentReports/{reportId}', region: FIRESTORE_REGION },
  async (event) => {
    const report = event.data?.data() as ContentReport | undefined;
    if (!report?.cityId) return;

    const uids = await recipientUids(report);
    const entries = await tokensForUids(uids);
    if (entries.length === 0) {
      logger.info('No push targets for report', { reportId: event.params.reportId });
      return;
    }

    const kind = ENTITY_LABELS[report.entityType] ?? 'פריט';
    const reason = REASON_LABELS[report.reason] ?? report.reason;

    await sendExpoPush(
      entries,
      `🚩 דיווח על ${kind}`,
      `${report.entityName} — ${reason}`,
      { type: 'contentReport', reportId: event.params.reportId, entityType: report.entityType, entityId: report.entityId },
    );

    logger.info('Report push sent', {
      reportId: event.params.reportId,
      recipients: uids.length,
      devices: entries.length,
    });
  },
);

/**
 * Same fix for eruv reports. EruvScreen used to notify eruv managers itself,
 * but that call reads pushTokens and is denied for any non-admin reporter — so
 * in practice it only ever fired when an admin happened to file the report.
 * Handled here instead; the client call is gone.
 */
export const onEruvReportCreated = onDocumentCreated(
  { document: 'eruvReports/{reportId}', region: FIRESTORE_REGION },
  async (event) => {
    const report = event.data?.data() as
      | { cityId?: string; type?: string; description?: string }
      | undefined;
    if (!report?.cityId) return;

    const snap = await db.collection('users').where('homeCityId', '==', report.cityId).get();
    const uids = new Set<string>();
    snap.forEach((d) => {
      const u = d.data() as UserDoc;
      const roles = rolesOf(u);
      if (roles.includes('eruv_manager') || roles.includes('city_admin')) {
        uids.add(u.uid ?? d.id);
      }
    });

    const entries = await tokensForUids([...uids]);
    if (entries.length === 0) return;

    const title = report.type === 'breach' ? '⚠️ פרצה בעירוב' : '❓ שאלה על עירוב';
    await sendExpoPush(entries, title, (report.description ?? '').slice(0, 120), {
      type: 'eruvReport',
      reportId: event.params.reportId,
    });
  },
);

// ── Incremental sync stamps ─────────────────────────────────────────────────

/**
 * Server-side half of the app's incremental sync (src/services/citySync.ts).
 *
 * Firestore runs with no local persistence in React Native, so every listener
 * reconnect is billed as a brand-new query: before this, each app open read
 * every synagogue, business, event and kashrut update in the city — ~860 reads
 * per open for a 500-synagogue city. The app now keeps its own copy and asks
 * only for documents with `syncedAt` past what it already has, plus tombstones
 * for anything deleted while it was away.
 *
 * Stamped here rather than by each writer because there are many writers — the
 * app's management screens, the admin console, the import scripts — and one
 * that forgets to stamp would leave its edit invisible to every synced phone
 * until their monthly full refresh. A trigger cannot forget. It also means a
 * client cannot set its own `syncedAt`: a forged value is overwritten, and one
 * pushed into the future would otherwise have stalled every phone's cursor.
 *
 * Retried, because a missed stamp is exactly that invisible edit.
 */
const SYNCED_COLLECTIONS = ['synagogues', 'businesses', 'events', 'kashrutUpdates'] as const;
type SyncedCollection = (typeof SYNCED_COLLECTIONS)[number];

/** A stamp this close to now is taken to be our own write coming back. */
const OWN_STAMP_WINDOW_MS = 5 * 60 * 1000;

function fieldEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  // Timestamp, GeoPoint and DocumentReference all carry their own isEqual.
  const eq = (a as { isEqual?: (o: unknown) => boolean }).isEqual;
  if (typeof eq === 'function') {
    return a.constructor === b.constructor && eq.call(a, b);
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a as object);
  const kb = Object.keys(b as object);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => fieldEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function changedKeys(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys].filter((k) => !fieldEqual(before[k], after[k]));
}

async function writeTombstone(collection: SyncedCollection, docId: string, cityId: string) {
  await db.collection('syncTombstones').doc(`${collection}__${docId}__${cityId}`).set({
    collection,
    docId,
    cityId,
    deletedAt: FieldValue.serverTimestamp(),
  });
}

function syncStamper(collection: SyncedCollection) {
  return onDocumentWritten(
    { document: `${collection}/{docId}`, region: FIRESTORE_REGION, retry: true },
    async (event) => {
      const docId = event.params.docId;
      const before = event.data?.before.exists ? event.data.before.data() : undefined;
      const after = event.data?.after.exists ? event.data.after.data() : undefined;

      // Deleted: phones that were offline would never learn of it from a
      // `syncedAt >` query, since the document is simply gone.
      if (!after) {
        if (typeof before?.cityId === 'string') await writeTombstone(collection, docId, before.cityId);
        return;
      }

      // Moved to another city: from the old city's point of view it is gone.
      if (typeof before?.cityId === 'string' && before.cityId !== after.cityId) {
        await writeTombstone(collection, docId, before.cityId);
      }

      // Our own stamp coming back as a write event. Without this the trigger
      // would stamp its own stamp forever.
      if (before) {
        const changed = changedKeys(before, after);
        const stamp = after.syncedAt as Timestamp | undefined;
        const fresh = stamp instanceof Timestamp
          && Math.abs(stamp.toMillis() - Date.now()) < OWN_STAMP_WINDOW_MS;
        if (changed.length === 0) return;
        if (changed.length === 1 && changed[0] === 'syncedAt' && fresh) return;
      }

      await event.data!.after.ref
        .update({ syncedAt: FieldValue.serverTimestamp() })
        .catch((e: { code?: number }) => {
          // Deleted between the write and this stamp: the delete has its own
          // event, which writes the tombstone. Anything else must retry.
          if (e?.code === 5 /* NOT_FOUND */) return;
          throw e;
        });
    },
  );
}

export const syncStampSynagogues = syncStamper('synagogues');
export const syncStampBusinesses = syncStamper('businesses');
export const syncStampEvents = syncStamper('events');
export const syncStampKashrutUpdates = syncStamper('kashrutUpdates');

// ── Account deletion ────────────────────────────────────────────────────────

/**
 * Deletes the caller's own account, and everything that is theirs.
 *
 * Google Play requires any app offering account creation to offer deletion from
 * inside the app, not only by writing to a support address. It has to run here
 * rather than on the client for two reasons: firestore.rules deliberately has
 * no `allow delete` on users/{uid} — an account document is not the account
 * holder's to remove, since deleting it would strip a role while leaving the
 * login working — and Admin SDK privileges are the only way to reach the Auth
 * record and the collections a user cannot query.
 *
 * WHAT IS DELETED AND WHAT IS KEPT is a real decision, not an implementation
 * detail, and the confirmation screen in the app states it in the same terms:
 *
 *   deleted     the login itself, the profile, this person's devices, their
 *               mikveh bookings (which also frees the slots for someone else),
 *               their analytics trail, and any submission still awaiting
 *               review — that last one is still theirs, nobody is relying on
 *               it, and it carries their name.
 *   kept, with  content already published to the community. A gemach the
 *   the name    neighbourhood uses, an event people are attending, a report a
 *   removed     manager is still working on — none of those stop mattering
 *               because the person who filed them left, and quietly deleting
 *               them would be a worse surprise than keeping them. The link to
 *               the person is severed instead.
 *
 * Ordering matters: Firestore first, Auth last. If this dies halfway the user
 * can sign in and retry, which is recoverable; deleting the login first would
 * strand the data with no one able to reach it.
 */
const DELETED = 'deleted-account';

/**
 * Paged, because analyticsEvents is one row per screen view per user and a
 * year-old account can hold thousands — reading them all into memory just to
 * count them would be the one deletion that fails. Firestore caps a batch at 500.
 */
const PAGE = 400;

async function drain(
  query: admin.firestore.Query,
  apply: (batch: admin.firestore.WriteBatch, ref: admin.firestore.DocumentReference) => void,
): Promise<number> {
  let total = 0;
  for (;;) {
    const snap = await query.limit(PAGE).get();
    if (snap.empty) return total;
    const batch = db.batch();
    snap.docs.forEach((d) => apply(batch, d.ref));
    await batch.commit();
    total += snap.size;
    // Only deletes and field-clearing updates are passed in, so a written row
    // stops matching the query — an update that left it matching would spin here.
    if (snap.size < PAGE) return total;
  }
}

const deleteAll = (query: admin.firestore.Query) =>
  drain(query, (batch, ref) => batch.delete(ref));

const anonymiseAll = (query: admin.firestore.Query, fields: Record<string, unknown>) =>
  drain(query, (batch, ref) => batch.update(ref, fields));

export const deleteMyAccount = onCall({ region: REGION, timeoutSeconds: 300 }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError('unauthenticated', 'יש להתחבר כדי למחוק חשבון.');
  }
  // Guests are anonymous sessions with nothing to delete, and signing out is
  // already the whole of it — but the Auth record would linger, so remove it.
  const isAnonymous = request.auth?.token?.firebase?.sign_in_provider === 'anonymous';

  const removed: Record<string, number> = {};
  const kept: Record<string, number> = {};

  if (!isAnonymous) {
    // Bookings are released rather than merely unlinked: a held slot with no
    // one behind it would block the next woman from booking that time.
    //
    // Walked per mikveh rather than as one collectionGroup('appointments')
    // query, which would have been shorter and would have thrown. A collection
    // GROUP query needs a collection-group-scoped index even for a single
    // equality filter, and Firestore does not create those automatically — this
    // project has no index config at all. It would have failed with
    // FAILED_PRECONDITION at the one moment that matters, halfway through a
    // deletion, on a path nobody exercises until a real user asks to leave.
    // There are a handful of mikvaot per city, and this runs once per account.
    const mikvaot = await db.collection('mikvaot').get();
    let appointments = 0;
    for (const mikveh of mikvaot.docs) {
      const appts = await mikveh.ref.collection('appointments')
        .where('userId', '==', uid).get();
      for (const appt of appts.docs) {
        const slotIds = (appt.data().slotIds as string[] | undefined) ?? [appt.id];
        await Promise.all(slotIds.map((sid) =>
          mikveh.ref.collection('appointmentSlots').doc(sid).delete().catch(() => undefined)));
        await appt.ref.delete().catch(() => undefined);
      }
      appointments += appts.size;
    }
    removed.appointments = appointments;

    // Synagogue communities: the membership, the admin grant and the account's
    // place on past messages. Walked per synagogue for the reason above; only
    // the ones ever opened to membership have anything.
    const communities = await db.collection('synagogues').where('communityEnabled', 'in', [true, false]).get();
    for (const syn of communities.docs) {
      await syn.ref.collection('members').doc(uid).delete().catch(() => undefined);
      await syn.ref.collection('private').doc('community')
        .update({ adminUids: FieldValue.arrayRemove(uid) }).catch(() => undefined);
      // Charges stay as the shul's own record, no longer tied to an account.
      const charges = await syn.ref.collection('charges').where('memberUid', '==', uid).get();
      await Promise.all(charges.docs.map((c) => c.ref.update({ memberUid: null })));
      const messages = await syn.ref.collection('messages').where('recipientUids', 'array-contains', uid).get();
      await Promise.all(messages.docs.map((m) => m.ref.update({ recipientUids: FieldValue.arrayRemove(uid) })));
    }

    removed.devices = await deleteAll(db.collection('pushTokens').where('uid', '==', uid));
    removed.analytics = await deleteAll(db.collection('analyticsEvents').where('uid', '==', uid));
    removed.pendingGemachs = await deleteAll(
      db.collection('pending_gemachs').where('submittedBy', '==', uid));
    removed.pendingShabbatGoys = await deleteAll(
      db.collection('shabbatGoys').where('createdBy', '==', uid).where('status', '==', 'pending'));
    kept.shabbatGoys = await anonymiseAll(
      db.collection('shabbatGoys').where('createdBy', '==', uid), { createdBy: DELETED, createdByName: null });
    removed.pendingEvents = await deleteAll(
      db.collection('pending_events').where('submittedBy', '==', uid));
    // Questions of halacha are private to the asker; what a rabbi published
    // from one is a separate document and stays — without the asker's name.
    const asked = await db.collection('halachaQuestions').where('askerUid', '==', uid).get();
    await Promise.all(asked.docs.map((d) => d.data().publishedShutId
      ? db.collection('shut').doc(d.data().publishedShutId).update({ askerLabel: '', askerDisplay: 'anon' }).catch(() => undefined)
      : undefined));
    removed.halachaQuestions = await deleteAll(
      db.collection('halachaQuestions').where('askerUid', '==', uid));

    kept.gemachs = await anonymiseAll(
      db.collection('gemachs').where('createdBy', '==', uid), { createdBy: DELETED });
    kept.events = await anonymiseAll(
      db.collection('events').where('createdBy', '==', uid), { createdBy: DELETED });
    kept.eruvReports = await anonymiseAll(
      db.collection('eruvReports').where('userId', '==', uid),
      { userId: DELETED, userDisplayName: FieldValue.delete() });
    kept.contentReports = await anonymiseAll(
      db.collection('contentReports').where('userId', '==', uid),
      { userId: DELETED, userName: FieldValue.delete() });

    await db.collection('users').doc(uid).delete().catch(() => undefined);
  }

  // Last, so a failure anywhere above leaves an account that can sign in and
  // try again rather than data nobody can reach.
  await admin.auth().deleteUser(uid);

  logger.info('account deleted', { uid, anonymous: isAnonymous, removed, kept });
  return { removed, kept };
});

// ── Deceased registers ──────────────────────────────────────────────────────

/**
 * Weekly refresh of each burial society's public deceased register into
 * `deceased` — see deceasedSync.ts for why it is a copy and how it diffs.
 * Sunday night: registers are updated during the working week, and nobody is
 * searching at 03:00. One source failing does not stop the others.
 */
export const syncDeceased = onSchedule(
  { schedule: '0 3 * * 0', timeZone: 'Asia/Jerusalem', region: REGION, timeoutSeconds: 540, memory: '1GiB' },
  async () => {
    for (const src of DECEASED_SOURCES) {
      try {
        const result = await syncDeceasedSource(db, src);
        logger.info('deceased register synced', { source: src.source, ...result });
        if (result.skippedDelete) {
          logger.warn('deceased sync fetched far fewer rows than stored; deletions skipped', { source: src.source });
        }
      } catch (e) {
        logger.error('deceased register sync failed', { source: src.source, error: String(e) });
      }
    }
  },
);

// ── Client-initiated broadcast ──────────────────────────────────────────────
//
// sendPushToCity / sendPushToRoles in the app used to read pushTokens and POST
// to exp.host straight from the device. On native that works; from the web build
// the browser blocks the POST (exp.host sends no CORS headers), so a manager
// publishing from kehilink.com saved the change and nobody was notified. The
// send has to come from a server, which also means the token lookup no longer
// depends on the caller being allowed to read pushTokens.

const PUSH_SENDER_ROLES = [
  'city_admin', 'super_admin', 'dev', 'content_admin',
  'eruv_manager', 'event_manager', 'kosher_manager',
];

/** The devices a city-wide notice goes to. */
async function broadcastEntries(cityId: string, { areaIds, roles, excludeGuests, audience }: {
  areaIds?: string[] | null; roles?: string[] | null; excludeGuests?: boolean; audience?: 'men' | 'women';
} = {}): Promise<TokenEntry[]> {
  const tokensRef = db.collection('pushTokens');
  const snap = cityId === 'all' ? await tokensRef.get() : await tokensRef.where('cityId', '==', cityId).get();
  // A broadcast is for the city's real audience. Devices signed in to a dev-team
  // account (super_admin, dev, or one flagged isTestAccount) are left out, so the
  // developers' own phones don't receive — or inflate the count of — every
  // announcement. A hidden city is where things are tried before residents see
  // them, so there they are kept in. The console's recipient count applies the
  // same rule.
  const rehearsal = cityId !== 'all' && (await db.collection('cities').doc(cityId).get()).data()?.hidden === true;
  const testUids = new Set((await db.collection('users').where('isTestAccount', '==', true).get()).docs.map((d) => d.id));
  // Audience targeting: a women's-only notice skips accounts that said "גבר",
  // and vice versa. Only a stated opposite excludes — "לא משנה", an account from
  // before the question existed, and a guest (no profile) all still receive it,
  // because dropping people on a missing answer would silently under-deliver.
  const skipGender = audience === 'women' ? 'male' : audience === 'men' ? 'female' : null;
  const genderOf = new Map<string, string>();
  if (skipGender) {
    const uids = Array.from(new Set(snap.docs.map((d) => d.data().uid).filter(Boolean))) as string[];
    for (let i = 0; i < uids.length; i += 300) {
      const refs = uids.slice(i, i + 300).map((u) => db.collection('users').doc(u));
      for (const u of await db.getAll(...refs)) {
        const g = u.data()?.gender;
        if (g) genderOf.set(u.id, g);
      }
    }
  }
  const entries: TokenEntry[] = [];
  snap.forEach((d) => {
    const t = d.data();
    if (!t.token) return;
    const heldRoles: string[] = t.roles ?? [t.role];
    if (!rehearsal && (heldRoles.some((r) => r === 'super_admin' || r === 'dev') || testUids.has(t.uid))) return;
    if (excludeGuests && t.role === 'guest') return;
    if (skipGender && genderOf.get(t.uid) === skipGender) return;
    if (areaIds && !areaIds.includes(t.homeAreaId)) return;
    if (roles) {
      const tokenRoles: string[] = t.roles ?? [t.role];
      if (!tokenRoles.some((r) => roles.includes(r))) return;
    }
    entries.push({ docId: d.id, token: t.token, lang: t.lang });
  });
  return entries;
}

/**
 * Each device in its own language where the words are fixed (a template); the
 * publisher's Hebrew for the rest, including devices that never said.
 */
async function sendLocalized(
  entries: TokenEntry[], title: string, body: string, template: PushTemplate | undefined,
  data: Record<string, unknown>, channelId?: string,
): Promise<{ ok: number; failReasons: string[] }> {
  let rest = entries;
  const total = { ok: 0, failReasons: [] as string[] };
  const send = async (group: TokenEntry[], t: string, b: string) => {
    const r = await sendExpoPush(group, t, b, data, channelId);
    total.ok += r.ok;
    total.failReasons.push(...r.failReasons);
  };
  if (template?.type === 'eruv' || (template?.type === 'kashrut' && Array.isArray(template.changes))) {
    const translations = template.type === 'kashrut' && template.businessId
      ? (await db.collection('businesses').doc(template.businessId).get()).data()?.translations
      : undefined;
    for (const lang of PUSH_LANGS) {
      const group = rest.filter((e) => e.lang === lang);
      if (!group.length) continue;
      const text = renderPush(template, lang, translations?.[lang]?.name);
      await send(group, text.title, text.body);
      rest = rest.filter((e) => e.lang !== lang);
    }
  }
  await send(rest, title, body);
  return total;
}

export const sendPush = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'יש להתחבר.');

  const { cityId, title, body, data, areaIds, roles, excludeGuests, channelId, audience, template } = (request.data ?? {}) as {
    cityId?: string; title?: string; body?: string;
    data?: Record<string, unknown>; areaIds?: string[] | null; roles?: string[] | null;
    excludeGuests?: boolean; channelId?: string;
    audience?: 'men' | 'women'; template?: PushTemplate;
  };
  if (!cityId || !title) throw new HttpsError('invalid-argument', 'cityId ו-title נדרשים.');

  const me = (await db.collection('users').doc(uid).get()).data() ?? {};
  const myRoles: string[] = me.roles ?? [me.role ?? 'user'];
  if (!myRoles.some((r) => PUSH_SENDER_ROLES.includes(r))) {
    throw new HttpsError('permission-denied', 'אין הרשאה לשלוח התראות.');
  }
  const unscoped = myRoles.includes('super_admin') || myRoles.includes('dev');
  if (cityId === 'all' ? !unscoped : (!unscoped && cityId !== (me.homeCityId ?? me.cityId))) {
    throw new HttpsError('permission-denied', 'אין הרשאה לעיר זו.');
  }

  const entries = await broadcastEntries(cityId, { areaIds, roles, excludeGuests, audience });

  const { ok, failReasons } = await sendLocalized(entries, title, body ?? '', template, data ?? {}, channelId);
  return { targeted: entries.length, sent: ok, failReasons };
});
// ── Kashrut changes waiting to be published ─────────────────────────────────
//
// Whether a mashgiach may tell the public that a certificate was pulled or
// returned is each city's choice (cities/{id}.permissions). It cannot be the
// general send permission: that sends any text to the whole city. So the server
// records what actually changed on the business, and publishing means releasing
// one of those records — the server writes the words.

const changeId = (businessId: string, key: string) =>
  `${businessId}__${createHash('sha1').update(key).digest('hex').slice(0, 16)}`;

export const recordKashrutChange = onDocumentUpdated(
  { document: 'businesses/{businessId}', region: FIRESTORE_REGION },
  async (event) => {
    const before = event.data?.before.data();
    const after = event.data?.after.data();
    if (!before || !after) return;
    const found = transitions((before.kosherCertificates ?? []) as Cert[], (after.kosherCertificates ?? []) as Cert[]);
    const businessId = event.params.businessId;
    const changedAt = Timestamp.fromDate(new Date(event.time));

    for (const t of found) {
      const ref = db.collection('kashrutChanges').doc(changeId(businessId, t.key));
      await db.runTransaction(async (tx) => {
        const prev = (await tx.get(ref)).data();
        // Delivery is at-least-once and unordered.
        if (prev && prev.changedAt.toMillis() >= changedAt.toMillis()) return;
        // Pulled and put back before anyone was told: nothing to tell.
        if (prev?.status === 'pending' && prev.direction !== t.direction) {
          tx.delete(ref);
          return;
        }
        const kind = t.kind === 'added' && prev?.direction === 'down' ? 'returned' : t.kind;
        tx.set(ref, {
          cityId: after.cityId, businessId, businessName: after.name ?? '',
          certKey: t.key, certType: t.certType, issuedBy: t.issuedBy,
          direction: t.direction, kind, rabbanutActive: t.rabbanutActive,
          status: 'pending', changedAt,
        });
      });
    }
  },
);

// A manager publishing from the editor writes the update directly; the matching
// record is then no longer waiting.
export const clearPublishedKashrutChange = onDocumentCreated(
  { document: 'kashrutUpdates/{updateId}', region: FIRESTORE_REGION },
  async (event) => {
    const u = event.data?.data();
    if (!u || u.fromChange || !u.businessId) return;
    const snap = await db.collection('kashrutChanges').where('businessId', '==', u.businessId).get();
    await Promise.all(snap.docs.map((d) => {
      const c = d.data();
      const same = c.status === 'pending' && c.certType === u.certType && c.direction === u.direction
        && (c.certType === 'local_rabbanut' || (u.tags ?? []).includes(c.issuedBy));
      return same ? d.ref.update({ status: 'published' }) : null;
    }));
  },
);

const KASHRUT_UPDATE_TTL_DAYS = 30;
const NOTICE_GAP_MS = 10 * 60 * 1000;

/**
 * action 'publish' / 'dismiss' on one pending change, or 'notify': a mashgiach
 * who may not publish tells the city's kosher_manager that something waits.
 */
export const kashrutChangeAction = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'יש להתחבר.');
  const { action, changeId: id, businessId } = (request.data ?? {}) as {
    action?: 'publish' | 'dismiss' | 'notify'; changeId?: string; businessId?: string;
  };
  const me = (await db.collection('users').doc(uid).get()).data() ?? {};
  const roles: string[] = me.roles ?? [me.role ?? 'user'];
  const supervises = (bizId: string) => roles.includes('mashgiach') && (me.supervisedBusinessIds ?? []).includes(bizId);
  const refuse = () => new HttpsError('permission-denied', 'אין הרשאה לפעולה זו.');

  if (action === 'notify') {
    if (!businessId || !supervises(businessId)) throw refuse();
    const biz = (await db.collection('businesses').doc(businessId).get()).data();
    if (!biz) throw new HttpsError('not-found', 'העסק לא נמצא.');
    const mark = db.collection('kashrutNotices').doc(businessId);
    const fresh = await db.runTransaction(async (tx) => {
      const last = (await tx.get(mark)).data()?.sentAt as Timestamp | undefined;
      if (last && Date.now() - last.toMillis() < NOTICE_GAP_MS) return false;
      tx.set(mark, { sentAt: Timestamp.now() });
      return true;
    });
    if (!fresh) return { sent: 0 };
    const managers = (await db.collection('users').where('homeCityId', '==', biz.cityId).get()).docs
      .filter((d) => (d.data().roles ?? [d.data().role]).includes('kosher_manager'))
      .map((d) => d.id);
    const { ok } = await sendExpoPush(await tokensForUids(managers),
      'שינוי כשרות ממתין לפרסום', `${biz.name} — עודכן על ידי המשגיח`, { screen: 'ManageKosher' });
    return { sent: ok };
  }

  if (!id || (action !== 'publish' && action !== 'dismiss')) throw new HttpsError('invalid-argument', 'בקשה לא תקינה.');
  const ref = db.collection('kashrutChanges').doc(id);
  const change = (await ref.get()).data();
  if (!change || change.status !== 'pending') throw new HttpsError('failed-precondition', 'השינוי כבר טופל.');

  const manager = roles.includes('super_admin') || roles.includes('dev')
    || (['city_admin', 'content_admin', 'kosher_manager'].some((r) => roles.includes(r)) && me.homeCityId === change.cityId);
  if (!manager) {
    // A mashgiach, only where the city allows it, and only a certificate leaving
    // or coming back — a new one is the kashrut manager's to announce.
    const city = (await db.collection('cities').doc(change.cityId).get()).data();
    if (action !== 'publish' || !supervises(change.businessId) || change.kind === 'added'
        || city?.permissions?.mashgiachPublishKashrut !== true) throw refuse();
  }

  if (action === 'dismiss') {
    await ref.update({ status: 'dismissed', handledBy: uid });
    return { sent: 0 };
  }

  const biz = (await db.collection('businesses').doc(change.businessId).get()).data();
  const active = activeKeys((biz?.kosherCertificates ?? []) as Cert[]);
  if (!biz || active.has(change.certKey) !== (change.direction === 'up')) {
    await ref.delete();
    throw new HttpsError('failed-precondition', 'מצב התעודה השתנה מאז. אין מה לפרסם.');
  }

  // Everything else of this business waiting in the same direction goes out with
  // it, in one notification: the rabbanut's removal takes the badatz with it.
  const others = (await db.collection('kashrutChanges').where('businessId', '==', change.businessId).get()).docs
    .filter((d) => {
      const c = d.data();
      return d.id !== id && c.status === 'pending' && c.cityId === change.cityId && c.direction === change.direction
        && active.has(c.certKey) === (c.direction === 'up') && (manager || c.kind !== 'added');
    });
  // Claiming the records and writing the updates together: two taps publish once.
  const published = await db.runTransaction(async (tx) => {
    const snaps = await tx.getAll(ref, ...others.map((d) => d.ref));
    if (snaps[0].data()?.status !== 'pending') throw new HttpsError('failed-precondition', 'השינוי כבר טופל.');
    return snaps.filter((s) => s.data()?.status === 'pending').map((s) => {
      const c = s.data()!;
      const text = updateText({
        certType: c.certType, issuedBy: c.issuedBy,
        direction: c.direction, rabbanutActive: active.has('rabbanut'),
      });
      tx.update(s.ref, { status: 'published', handledBy: uid });
      tx.set(db.collection('kashrutUpdates').doc(), {
        cityId: c.cityId, businessId: c.businessId, businessName: biz.name,
        direction: c.direction, certType: c.certType, tags: text.tags,
        ...(text.note ? { note: text.note } : {}),
        fromChange: s.id,
        createdAt: FieldValue.serverTimestamp(),
        expiresAt: Timestamp.fromMillis(Date.now() + KASHRUT_UPDATE_TTL_DAYS * 24 * 60 * 60 * 1000),
      });
      return { ...text, certType: c.certType as 'local_rabbanut' | 'badatz', direction: c.direction as 'up' | 'down' };
    });
  });
  const { ok } = await sendLocalized(await broadcastEntries(change.cityId),
    KASHRUT_PUSH_TITLE, pushBody(biz.name, published),
    { type: 'kashrut', businessId: change.businessId, businessName: biz.name, changes: published },
    { screen: 'KashrutUpdates' });
  return { sent: ok };
});

export * from './translateContent';
// שו"ת, phase D: answers in the archive that may already answer a new question.
export { findSimilarShut } from './shutSimilar';
export * from './invites';
