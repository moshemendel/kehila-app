/**
 * A synagogue's community: who joined, and the messages sent to them.
 * firestore.rules is what enforces who sees what; see the community block there.
 */
import {
  addDoc, collection, deleteDoc, doc, getDoc, onSnapshot, query, serverTimestamp,
  setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import app, { db } from './firebase';
import { CommunityMember, CommunityMessage, MemberStatus } from '../types';

/** Bump when the consent text in CommunitySection changes. */
export const CONSENT_VERSION = 1;

const members = (synId: string) => collection(db, 'synagogues', synId, 'members');
const member = (synId: string, id: string) => doc(db, 'synagogues', synId, 'members', id);

/** Whether this account runs the community. Anyone else is refused the read. */
export async function isCommunityAdmin(synId: string, uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'synagogues', synId, 'private', 'community'));
    return !!snap.data()?.adminUids?.includes(uid);
  } catch {
    return false;
  }
}

export const watchMembership = (synId: string, uid: string, cb: (m: CommunityMember | null) => void) =>
  onSnapshot(member(synId, uid),
    (s) => cb(s.exists() ? ({ id: s.id, ...s.data() } as CommunityMember) : null),
    () => cb(null));

export const requestToJoin = (synId: string, uid: string, displayName: string, phone: string) =>
  setDoc(member(synId, uid), {
    uid, displayName, phone, status: 'pending', source: 'app', groups: [],
    consent: { version: CONSENT_VERSION, at: serverTimestamp() },
    createdAt: serverTimestamp(),
  });

/** Leave, withdraw a request, or (an admin) remove someone. */
export const removeMember = (synId: string, id: string) => deleteDoc(member(synId, id));

export const watchMembers = (synId: string, cb: (list: CommunityMember[]) => void, onError: () => void) =>
  onSnapshot(members(synId), (s) => cb(
    s.docs.map((d) => ({ id: d.id, ...d.data() } as CommunityMember))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'he')),
  ), onError);

export const setMemberStatus = (synId: string, id: string, status: MemberStatus) =>
  updateDoc(member(synId, id), { status, updatedAt: serverTimestamp() });

export const updateMember = (synId: string, id: string, data: Pick<CommunityMember, 'displayName' | 'phone' | 'groups'>) =>
  updateDoc(member(synId, id), { ...data, updatedAt: serverTimestamp() });

export const addManualMember = (synId: string, displayName: string, phone: string, groups: string[]) =>
  addDoc(members(synId), {
    uid: null, displayName, phone, groups, status: 'active', source: 'manual', createdAt: serverTimestamp(),
  });

/** Approve a request from someone who was already typed in by hand: one record remains. */
export function approveAndMerge(synId: string, request: CommunityMember, manual: CommunityMember) {
  const batch = writeBatch(db);
  batch.update(member(synId, request.id), {
    status: 'active',
    groups: manual.groups,
    phone: request.phone || manual.phone,
    updatedAt: serverTimestamp(),
  });
  batch.delete(member(synId, manual.id));
  return batch.commit();
}

/** A member's own messages; `uid` null is the admin's view of everything sent. */
export function watchMessages(synId: string, uid: string | null, cb: (list: CommunityMessage[]) => void) {
  const all = collection(db, 'synagogues', synId, 'messages');
  const q = uid ? query(all, where('recipientUids', 'array-contains', uid)) : all;
  return onSnapshot(q, (s) => cb(
    s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) } as CommunityMessage))
      .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)),
  ), () => cb([]));
}

/** `memberIds` null sends to every active member. */
export async function sendCommunityMessage(
  synagogueId: string, title: string, body: string, memberIds: string[] | null,
): Promise<{ recipients: number }> {
  const call = httpsCallable(getFunctions(app, 'europe-west1'), 'sendCommunityMessage');
  const res = await call({ synagogueId, title, body, memberIds });
  return res.data as { recipients: number };
}
