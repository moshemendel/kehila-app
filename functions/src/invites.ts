/**
 * One-time invitation links for office holders (gabbai, managers, …).
 *
 * WHY A LINK AND NOT "register, then ask an admin": every manager used to have
 * to sign up as an ordinary resident, then wait for an admin to find the account
 * and attach a role and a synagogue. The link collapses that: the admin
 * prepares the role + assignment once, the invitee opens the link, signs in
 * (e-mail/password or Google — a real account, never a guest) and the grant is
 * applied to *that* account on the spot.
 *
 * TRUST MODEL. Firestore rules cannot express "whoever holds this secret may
 * give themselves a role", and must not: the users rule is the thing that stops
 * self-promotion. So all three operations are callables that run with Admin SDK
 * rights and re-implement the rules' authority checks here (see mayGrant). The
 * `invites` collection has NO client write access at all, and creators may only
 * read their own (to list and revoke).
 *
 * THE TOKEN is 256 random bits. Only its SHA-256 is stored (as the document
 * id), so a database reader cannot reconstruct a working link. It is shown once,
 * at creation. Single use: redemption flips status inside a transaction, so two
 * concurrent redemptions cannot both win. Expires after 7 days.
 */

import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import * as admin from 'firebase-admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { createHash, randomBytes } from 'crypto';

const REGION = 'europe-west1';
const db = () => admin.firestore();

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Highest authority first — mirrors src/utils/roleKeys.ts (generated). */
const ROLE_PRIORITY = [
  'super_admin', 'dev', 'city_admin', 'content_admin', 'synagogue_manager',
  'event_manager', 'kosher_manager', 'mikveh_manager', 'eruv_manager',
  'mashgiach', 'business_manager', 'mikveh_attendant', 'gabbai',
] as const;
type Role = typeof ROLE_PRIORITY[number];

/** Roles that hold authority over other accounts — never grantable by link. */
const AUTHORITY_ROLES: Role[] = ['super_admin', 'dev', 'city_admin'];

/** Which array on the user document a per-object role is assigned through. */
const ASSIGNMENT_FIELD: Partial<Record<Role, { field: string; collection: string }>> = {
  gabbai:           { field: 'managedSynagogueIds',   collection: 'synagogues' },
  mikveh_attendant: { field: 'managedMikvehIds',      collection: 'mikvaot' },
  mashgiach:        { field: 'supervisedBusinessIds', collection: 'businesses' },
  business_manager: { field: 'managedRestaurantIds',  collection: 'businesses' },
};

/** Tier-2 managers may appoint exactly one tier-3 role — mirrors delegates() in the rules. */
const DELEGATES: Record<string, Role> = {
  synagogue_manager: 'gabbai',
  mikveh_manager: 'mikveh_attendant',
  kosher_manager: 'mashgiach',
};

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLE_PRIORITY as readonly string[]).includes(r);
const primaryOf = (roles: string[]): string =>
  ROLE_PRIORITY.find((r) => roles.includes(r)) ?? 'user';

function rolesOfDoc(data: admin.firestore.DocumentData | undefined): string[] {
  if (!data) return [];
  const arr = Array.isArray(data.roles) ? (data.roles as string[]) : [data.role ?? 'user'];
  return arr.filter((r) => r !== 'user');
}

/** Real signed-in account, not an anonymous guest session. */
function requireAccount(request: CallableRequest): string {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'יש להתחבר.');
  if (request.auth?.token?.firebase?.sign_in_provider === 'anonymous') {
    throw new HttpsError('unauthenticated', 'יש להירשם או להתחבר עם חשבון כדי להמשיך.');
  }
  return uid;
}

/**
 * May `caller` hand out `roles` in `cityId`? Same answer the users rule gives:
 * super_admin/dev anything; city_admin of that city anything that is not
 * authority; a tier-2 manager of that city only their one operator role.
 */
function mayGrant(caller: admin.firestore.DocumentData, cityId: string, roles: Role[]): boolean {
  const held = rolesOfDoc(caller);
  if (held.includes('super_admin') || held.includes('dev')) return true;
  if (caller.homeCityId !== cityId) return false;
  if (held.includes('city_admin')) return roles.every((r) => !AUTHORITY_ROLES.includes(r));
  return roles.every((r) => held.some((h) => DELEGATES[h] === r));
}

// ── createInvite ────────────────────────────────────────────────────────────

interface CreateInviteData {
  cityId: string;
  roles: string[];
  /** e.g. { managedSynagogueIds: ['syn-12'] } — only the fields the roles use. */
  assignments?: Record<string, string[]>;
  /** Free text for the creator's own list ("הרב כהן – בית כנסת הגפן"). */
  label?: string;
}

export const createInvite = onCall({ region: REGION }, async (request: CallableRequest<CreateInviteData>) => {
  const uid = requireAccount(request);
  const { cityId, label } = request.data ?? ({} as CreateInviteData);
  const roles = (request.data?.roles ?? []).filter(isRole);
  if (!cityId || typeof cityId !== 'string') throw new HttpsError('invalid-argument', 'חסרה עיר.');
  if (roles.length === 0) throw new HttpsError('invalid-argument', 'יש לבחור לפחות תפקיד אחד.');

  const callerSnap = await db().collection('users').doc(uid).get();
  const caller = callerSnap.data();
  if (!caller || !mayGrant(caller, cityId, roles)) {
    throw new HttpsError('permission-denied', 'אין לך הרשאה להזמין לתפקיד הזה.');
  }

  // Per-object roles are meaningless without their objects, and each object
  // must really belong to this city — otherwise a city_admin could attach
  // another city's synagogue to a stranger.
  const assignments: Record<string, string[]> = {};
  for (const role of roles) {
    const spec = ASSIGNMENT_FIELD[role];
    if (!spec) continue;
    const ids = [...new Set((request.data.assignments?.[spec.field] ?? []).filter((x) => typeof x === 'string'))];
    if (ids.length === 0) {
      throw new HttpsError('invalid-argument', 'התפקיד דורש שיוך (בית כנסת / מקווה / עסק).');
    }
    const snaps = await Promise.all(ids.map((id) => db().collection(spec.collection).doc(id).get()));
    if (snaps.some((s) => !s.exists || s.data()?.cityId !== cityId)) {
      throw new HttpsError('invalid-argument', 'פריט המשויך אינו שייך לעיר שנבחרה.');
    }
    assignments[spec.field] = [...new Set([...(assignments[spec.field] ?? []), ...ids])];
  }

  const token = randomBytes(32).toString('base64url');
  const expiresAt = Timestamp.fromMillis(Date.now() + INVITE_TTL_MS);
  await db().collection('invites').doc(hashToken(token)).set({
    cityId,
    roles,
    assignments,
    label: (label ?? '').toString().slice(0, 80),
    status: 'open',
    createdBy: uid,
    createdByName: caller.displayName ?? '',
    createdAt: FieldValue.serverTimestamp(),
    expiresAt,
  });
  logger.info('invite created', { by: uid, cityId, roles });
  // The token leaves the server exactly once, here.
  return { token, expiresAtMs: expiresAt.toMillis(), inviteId: hashToken(token) };
});

// ── getInvite (preview before signing in) ───────────────────────────────────

type InviteState = 'open' | 'used' | 'expired' | 'revoked' | 'missing';

function stateOf(data: admin.firestore.DocumentData | undefined): InviteState {
  if (!data) return 'missing';
  if (data.status === 'used') return 'used';
  if (data.status === 'revoked') return 'revoked';
  if ((data.expiresAt as Timestamp).toMillis() < Date.now()) return 'expired';
  return 'open';
}

/**
 * What the landing screens (app and web console) show. Open to anyone holding
 * the token (the invitee has no account yet), so it reveals only what the invitee needs to recognise the invitation:
 * city, roles, the names of what they will manage, and who invited them.
 */
export const getInvite = onCall({ region: REGION }, async (request: CallableRequest<{ token: string }>) => {
  // No sign-in required: the invitee has no account yet and on the web console
  // not even a guest session. The token is the bearer secret, and the preview
  // shows only what the invitation itself says.
  const token = request.data?.token;
  if (!token || typeof token !== 'string' || token.length > 100) {
    return { state: 'missing' as InviteState };
  }
  const snap = await db().collection('invites').doc(hashToken(token)).get();
  const data = snap.data();
  const state = stateOf(data);
  if (state !== 'open' || !data) return { state };

  const city = await db().collection('cities').doc(data.cityId).get();
  const names: string[] = [];
  // Grouped by what the thing is, so the screen can say "בית כנסת: X" rather
  // than an unlabelled list that could be a shul, a shop or a mikveh.
  const KIND_LABEL: Record<string, string> = { synagogues: 'בית כנסת', mikvaot: 'מקווה', businesses: 'עסק' };
  const grouped: Record<string, string[]> = {};
  for (const [field, ids] of Object.entries(data.assignments as Record<string, string[]>)) {
    const spec = Object.values(ASSIGNMENT_FIELD).find((s) => s!.field === field);
    if (!spec) continue;
    const docs = await Promise.all(ids.map((id) => db().collection(spec.collection).doc(id).get()));
    docs.forEach((d) => {
      const n = d.data()?.name;
      if (!n) return;
      names.push(String(n));
      (grouped[KIND_LABEL[spec.collection]] ??= []).push(String(n));
    });
  }
  return {
    state,
    cityId: data.cityId as string,
    cityName: city.data()?.name ?? '',
    roles: data.roles as string[],
    assignedNames: names,
    assigned: Object.entries(grouped).map(([kind, list]) => ({ kind, names: list })),
    invitedBy: data.createdByName ?? '',
    label: data.label ?? '',
  };
});

// ── redeemInvite ────────────────────────────────────────────────────────────

export const redeemInvite = onCall({ region: REGION }, async (request: CallableRequest<{ token: string }>) => {
  const uid = requireAccount(request);
  const token = request.data?.token;
  if (!token || typeof token !== 'string' || token.length > 100) {
    throw new HttpsError('invalid-argument', 'קישור לא תקין.');
  }
  const inviteRef = db().collection('invites').doc(hashToken(token));
  const userRef = db().collection('users').doc(uid);
  const authUser = await admin.auth().getUser(uid);

  const result = await db().runTransaction(async (tx) => {
    const [inviteSnap, userSnap] = await Promise.all([tx.get(inviteRef), tx.get(userRef)]);
    const invite = inviteSnap.data();
    const state = stateOf(invite);
    if (state !== 'open' || !invite) {
      throw new HttpsError('failed-precondition', `invite-${state}`);
    }

    const existing = userSnap.data();
    const heldRoles = rolesOfDoc(existing);
    // A link must never lower or move an account that already runs a city.
    if (heldRoles.some((r) => AUTHORITY_ROLES.includes(r as Role))) {
      throw new HttpsError('failed-precondition', 'invite-account-is-admin');
    }

    const roles = [...new Set([...heldRoles, ...(invite.roles as string[])])];
    const update: Record<string, unknown> = {
      role: primaryOf(roles),
      roles,
      cityId: invite.cityId,
      homeCityId: invite.cityId,
      invitedBy: invite.createdBy,
    };
    // Union with anything already assigned — a person can be gabbai of two shuls.
    for (const [field, ids] of Object.entries(invite.assignments as Record<string, string[]>)) {
      const prior = (existing?.[field] as string[] | undefined) ?? [];
      update[field] = [...new Set([...prior, ...ids])];
    }

    if (existing) {
      tx.update(userRef, update);
    } else {
      // The app writes the profile at sign-up, but a failed write there would
      // otherwise strand a valid invitation: create it here instead.
      tx.set(userRef, {
        uid,
        email: authUser.email ?? null,
        displayName: authUser.displayName ?? '',
        photoURL: authUser.photoURL ?? null,
        managedSynagogueIds: [], managedRestaurantIds: [],
        createdAt: FieldValue.serverTimestamp(),
        ...update,
      });
    }
    tx.update(inviteRef, {
      status: 'used', usedBy: uid, usedByEmail: authUser.email ?? null,
      usedAt: FieldValue.serverTimestamp(),
    });
    return { roles, cityId: invite.cityId as string };
  });

  logger.info('invite redeemed', { uid, cityId: result.cityId, roles: result.roles });
  return result;
});

// ── revokeInvite ────────────────────────────────────────────────────────────

export const revokeInvite = onCall({ region: REGION }, async (request: CallableRequest<{ inviteId: string }>) => {
  const uid = requireAccount(request);
  const id = request.data?.inviteId;
  if (!id || typeof id !== 'string') throw new HttpsError('invalid-argument', 'חסר מזהה.');
  const ref = db().collection('invites').doc(id);
  const snap = await ref.get();
  const data = snap.data();
  if (!data) throw new HttpsError('not-found', 'ההזמנה לא נמצאה.');
  const caller = (await db().collection('users').doc(uid).get()).data();
  const isSuper = rolesOfDoc(caller).some((r) => r === 'super_admin' || r === 'dev');
  if (data.createdBy !== uid && !isSuper) throw new HttpsError('permission-denied', 'אין הרשאה.');
  if (data.status !== 'open') throw new HttpsError('failed-precondition', 'ההזמנה כבר אינה פעילה.');
  await ref.update({ status: 'revoked', revokedAt: FieldValue.serverTimestamp() });
  return { ok: true };
});
