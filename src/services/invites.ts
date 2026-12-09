import { getFunctions, httpsCallable } from 'firebase/functions';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, query, where, getDocs, Timestamp } from 'firebase/firestore';
import app, { db, auth } from './firebase';

/**
 * One-time role-invite links. The server half is functions/src/invites.ts —
 * read its header for the trust model. Nothing here grants anything; it only
 * asks the callables to.
 */

const fns = () => getFunctions(app, 'europe-west1');

/**
 * Where an invite link points. kehila-app.com is the console's hosting site
 * (kehila-admin repo); its /invite page offers both the app and the web console.
 */
export const INVITE_BASE_URL = 'https://kehila-app.com/invite/';
export const inviteUrl = (token: string) => `${INVITE_BASE_URL}${token}`;

const PENDING_KEY = '@pending_invite_token';

// ── Link parsing ─────────────────────────────────────────────────────────────

const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;

/**
 * Pulls the token out of either form of the link:
 *   kehila://invite/<token>              (opened by the landing page)
 *   https://…/invite/<token>             (if the https link is opened directly)
 * Returns null for any other URL, so the listener can ignore unrelated links.
 */
export function parseInviteUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/invite\/([^/?#]+)/);
  return m && TOKEN_RE.test(m[1]) ? m[1] : null;
}

// The token has to outlive the sign-in / registration detour (and a Google
// account-picker round trip), so it is parked on disk rather than in a param.
export const setPendingInvite = (t: string) => AsyncStorage.setItem(PENDING_KEY, t).catch(() => {});
export const getPendingInvite = () => AsyncStorage.getItem(PENDING_KEY).catch(() => null);
export const clearPendingInvite = () => AsyncStorage.removeItem(PENDING_KEY).catch(() => {});

// ── Callables ────────────────────────────────────────────────────────────────

export type InviteState = 'open' | 'used' | 'expired' | 'revoked' | 'missing';

export interface InvitePreview {
  state: InviteState;
  cityId?: string;
  cityName?: string;
  roles?: string[];
  assignedNames?: string[];
  assigned?: { kind: string; names: string[] }[];
  invitedBy?: string;
  label?: string;
}

export async function previewInvite(token: string): Promise<InvitePreview> {
  const call = httpsCallable<{ token: string }, InvitePreview>(fns(), 'getInvite');
  return (await call({ token })).data;
}

export async function redeemInvite(token: string): Promise<{ roles: string[]; cityId: string }> {
  const call = httpsCallable<{ token: string }, { roles: string[]; cityId: string }>(fns(), 'redeemInvite');
  return (await call({ token })).data;
}

export interface NewInvite {
  cityId: string;
  roles: string[];
  assignments?: Record<string, string[]>;
  label?: string;
}

export async function createInvite(input: NewInvite): Promise<{ token: string; expiresAtMs: number; inviteId: string }> {
  const call = httpsCallable<NewInvite, { token: string; expiresAtMs: number; inviteId: string }>(fns(), 'createInvite');
  return (await call(input)).data;
}

export async function revokeInvite(inviteId: string): Promise<void> {
  await httpsCallable(fns(), 'revokeInvite')({ inviteId });
}

// ── The creator's own list ───────────────────────────────────────────────────

export interface InviteRow {
  id: string;
  roles: string[];
  label: string;
  status: 'open' | 'used' | 'revoked';
  expired: boolean;
  usedByEmail?: string | null;
  expiresAt: Date;
  createdAt?: Date;
}

export async function getMyInvites(): Promise<InviteRow[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  // Sorted here, not by the query: where(createdBy) + orderBy(createdAt) would
  // need a composite index, and a creator has a handful of invites at most.
  const snap = await getDocs(query(collection(db, 'invites'), where('createdBy', '==', uid)));
  const rows = snap.docs.map((d) => {
    const x = d.data();
    const expiresAt = (x.expiresAt as Timestamp).toDate();
    return {
      id: d.id,
      roles: x.roles ?? [],
      label: x.label ?? '',
      status: x.status,
      expired: x.status === 'open' && expiresAt.getTime() < Date.now(),
      usedByEmail: x.usedByEmail ?? null,
      expiresAt,
      createdAt: (x.createdAt as Timestamp | undefined)?.toDate(),
    };
  });
  return rows.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
}

/** Hebrew explanation of a redeem/preview failure, for an Alert. */
export function inviteErrorText(e: any): string {
  const msg = String(e?.message ?? '');
  if (msg.includes('invite-used')) return 'ההזמנה כבר נוצלה. בקש מהמזמין קישור חדש.';
  if (msg.includes('invite-expired')) return 'תוקף ההזמנה פג. בקש מהמזמין קישור חדש.';
  if (msg.includes('invite-revoked')) return 'ההזמנה בוטלה. פנה למזמין.';
  if (msg.includes('invite-missing')) return 'הקישור אינו תקין.';
  if (msg.includes('invite-account-is-admin')) return 'חשבון זה כבר מוגדר כמנהל עיר, ולא ניתן לשנותו בקישור.';
  return 'לא הצלחנו להפעיל את ההזמנה. נסה שוב.';
}
