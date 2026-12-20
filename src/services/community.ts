/**
 * A synagogue's community: who joined, and the messages sent to them.
 * firestore.rules is what enforces who sees what; see the community block there.
 */
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp,
  setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import app, { db } from './firebase';
import { Charge, ChargeKind, ChargeStatus, CommunityMember, CommunityMessage, BoardItem, Memorial, MemberStatus, Expense, ExpenseCategory, Provider, ProviderRole, PaidMethod, Synagogue } from '../types';

/** Bump when the consent text in CommunitySection changes. */
export const CONSENT_VERSION = 2;

const members = (synId: string) => collection(db, 'synagogues', synId, 'members');
const member = (synId: string, id: string) => doc(db, 'synagogues', synId, 'members', id);
const charges = (synId: string) => collection(db, 'synagogues', synId, 'charges');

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
export async function approveAndMerge(synId: string, request: CommunityMember, manual: CommunityMember) {
  // What they owed under the typed-in record moves with them.
  const owed = await getDocs(query(charges(synId), where('memberId', '==', manual.id)));
  const batch = writeBatch(db);
  owed.docs.forEach((d) => batch.update(d.ref, {
    memberId: request.id, memberUid: request.uid, updatedAt: serverTimestamp(),
  }));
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

const memorials = (synId: string) => collection(db, 'synagogues', synId, 'memorials');

export const watchMemorials = (synId: string, cb: (list: Memorial[]) => void, onError: () => void) =>
  onSnapshot(memorials(synId), (s) => cb(
    s.docs.map((d) => ({ id: d.id, ...d.data() } as Memorial))
      .sort((a, b) => a.name.localeCompare(b.name, 'he')),
  ), onError);

/** `id` null adds a new one. */
export function saveMemorial(synId: string, id: string | null, data: Omit<Memorial, 'id'>) {
  const record = { ...data, updatedAt: serverTimestamp() };
  return id ? updateDoc(doc(memorials(synId), id), record) : addDoc(memorials(synId), record);
}

export const deleteMemorial = (synId: string, id: string) => deleteDoc(doc(memorials(synId), id));

const boardItems = (synId: string) => collection(db, 'synagogues', synId, 'boardItems');

export const watchBoardItems = (synId: string, cb: (list: BoardItem[]) => void, onError: () => void) =>
  onSnapshot(boardItems(synId), (s) => cb(
    s.docs.map((d) => ({ id: d.id, ...d.data() } as BoardItem))
      .sort((a, b) => a.text.localeCompare(b.text, 'he')),
  ), onError);

/** `id` null adds a new one. */
export function saveBoardItem(synId: string, id: string | null, data: Omit<BoardItem, 'id'>) {
  const record = { ...data, updatedAt: serverTimestamp() };
  return id ? updateDoc(doc(boardItems(synId), id), record) : addDoc(boardItems(synId), record);
}

export const deleteBoardItem = (synId: string, id: string) => deleteDoc(doc(boardItems(synId), id));

export const EXPENSE_CATEGORIES: Record<ExpenseCategory, string> = {
  provider: 'נותני שירות', kiddush: 'כיבוד וקידוש', shopping: 'קניות', cleaning: 'ניקיון וציוד',
  maintenance: 'תחזוקה ותיקונים', utilities: 'חשמל ומים', other: 'אחר',
};
export const PROVIDER_ROLES: Record<ProviderRole, string> = {
  rav: 'רב', chazan: 'חזן / בעל קורא', teacher: 'מוסר שיעור', cleaner: 'ניקיון', other: 'אחר',
};

const providers = (synId: string) => collection(db, 'synagogues', synId, 'providers');

export const watchProviders = (synId: string, cb: (list: Provider[]) => void, onError: () => void) =>
  onSnapshot(providers(synId), (s) => cb(
    s.docs.map((d) => ({ id: d.id, ...d.data() } as Provider))
      .sort((a, b) => a.name.localeCompare(b.name, 'he')),
  ), onError);

/** `id` null adds a new one. */
export function saveProvider(synId: string, id: string | null, data: Omit<Provider, 'id'>) {
  const record = { ...data, updatedAt: serverTimestamp() };
  return id ? updateDoc(doc(providers(synId), id), record) : addDoc(providers(synId), record);
}
export const deleteProvider = (synId: string, id: string) => deleteDoc(doc(providers(synId), id));

const expenses = (synId: string) => collection(db, 'synagogues', synId, 'expenses');

/** Newest first. */
export const watchExpenses = (synId: string, cb: (list: Expense[]) => void, onError: () => void) =>
  onSnapshot(expenses(synId), (s) => cb(
    s.docs.map((d) => ({ id: d.id, ...d.data() } as Expense))
      .sort((a, b) => b.date.localeCompare(a.date)),
  ), onError);

export const addExpense = (synId: string, createdBy: string, data: Omit<Expense, 'id'>) =>
  addDoc(expenses(synId), { ...data, createdBy, createdAt: serverTimestamp() });
export const setExpenseReimbursed = (synId: string, id: string, reimbursed: boolean) =>
  updateDoc(doc(expenses(synId), id), { reimbursed });
export const deleteExpense = (synId: string, id: string) => deleteDoc(doc(expenses(synId), id));

/** A member's own charges; `uid` null is the admin's view of them all. Newest first. */
export function watchCharges(synId: string, uid: string | null, cb: (list: Charge[]) => void) {
  const q = uid ? query(charges(synId), where('memberUid', '==', uid)) : charges(synId);
  return onSnapshot(q, (s) => cb(
    s.docs.map((d) => ({ id: d.id, ...d.data() } as Charge)).sort((a, b) => b.date.localeCompare(a.date)),
  ), () => cb([]));
}

export const addCharge = (
  synId: string, createdBy: string, to: CommunityMember,
  charge: { kind: ChargeKind; amountAgorot: number; date: string; note: string },
) => addDoc(charges(synId), {
  ...charge, memberId: to.id, memberUid: to.uid, memberName: to.displayName,
  status: 'open', createdBy, createdAt: serverTimestamp(),
});

export type Payment = { paidMethod: PaidMethod; paidNote: string };

export const setChargeStatus = (synId: string, id: string, status: ChargeStatus, payment?: Payment) =>
  updateDoc(doc(charges(synId), id), {
    status, updatedAt: serverTimestamp(), ...payment, ...(status === 'paid' ? { paidAt: serverTimestamp() } : {}),
  });

/** The member says they paid; the gabbai confirms. */
export const editPaidCharge = (synId: string, id: string, payment: Payment, note: string) =>
  updateDoc(doc(charges(synId), id), { ...payment, note, updatedAt: serverTimestamp() });

/** For good. The rules allow it for a paid charge only. */
export const deleteCharge = (synId: string, id: string) => deleteDoc(doc(charges(synId), id));

/** A member says they paid or donated without a charge from the gabbai; it waits for his confirmation. */
export const reportOwnPayment = (
  synId: string, uid: string, displayName: string,
  charge: { kind: ChargeKind; amountAgorot: number; date: string; note: string }, payment: Payment,
) => addDoc(charges(synId), {
  ...charge, ...payment, memberId: uid, memberUid: uid, memberName: displayName,
  status: 'reported', createdBy: uid, createdAt: serverTimestamp(), reportedAt: serverTimestamp(),
});

export const reportPaid =(synId: string, id: string, payment: Payment) =>
  updateDoc(doc(charges(synId), id), { status: 'reported', reportedAt: serverTimestamp(), ...payment });

export async function sendPaymentReminder(synagogueId: string, memberIds: string[]): Promise<{ recipients: number }> {
  const call = httpsCallable(getFunctions(app, 'europe-west1'), 'sendCommunityMessage');
  const res = await call({ synagogueId, memberIds, kind: 'reminder' });
  return res.data as { recipients: number };
}

/**
 * Every synagogue whose community is open. A listener that errors is dead for
 * good, so a failure must not leave the list empty until the app restarts:
 * keep what was shown and listen again a little later.
 */
export function watchCommunitySynagogues(cb: (list: Synagogue[]) => void) {
  let stop: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let cancelled = false;
  let wait = 3000;
  const start = () => {
    stop = onSnapshot(query(collection(db, 'synagogues'), where('communityEnabled', '==', true)),
      (s) => {
        wait = 3000;
        cb(s.docs.map((d) => ({ id: d.id, ...d.data() } as Synagogue))
          .sort((a, b) => a.name.localeCompare(b.name, 'he')));
      },
      () => {
        if (cancelled) return;
        stop?.();
        timer = setTimeout(start, wait);
        wait = Math.min(wait * 2, 60000);
      });
  };
  start();
  return () => { cancelled = true; stop?.(); if (timer) clearTimeout(timer); };
}

/**
 * Whether this synagogue's community is open, straight from the server. The
 * synagogue the page was opened with comes from the phone's stored copy of the
 * city, which can miss a change; this is what the community block trusts.
 */
export function watchCommunityEnabled(synId: string, cb: (enabled: boolean) => void) {
  return onSnapshot(doc(db, 'synagogues', synId), (s) => cb(s.exists() && s.data().communityEnabled === true), () => {});
}
