import {
  collection, doc, onSnapshot, query, updateDoc, where, Timestamp,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import app, { db } from './firebase';
import { AppUser, HalachaQuestion, ShutEntry, ShutMinhag, ShutSettings } from '../types';

/**
 * The שו"ת section. Questions are read here and changed only through the
 * server (functions/src/shut.ts), which routes them by topic and shift and
 * sends the notifications. See docs/shut-plan.md.
 */

const fns = () => getFunctions(app, 'europe-west1');
const COL = 'halachaQuestions';

const toDate = (v: unknown): Date | null =>
  v instanceof Timestamp ? v.toDate() : v instanceof Date ? v : null;

function fromDoc(id: string, d: Record<string, any>): HalachaQuestion {
  return {
    id,
    cityId: d.cityId,
    askerUid: d.askerUid,
    topicId: d.topicId ?? 'other',
    minhag: d.minhag,
    publishConsent: d.publishConsent !== false,
    status: d.status,
    assignedRabbiId: d.assignedRabbiId ?? null,
    claimedAt: toDate(d.claimedAt),
    dueAt: toDate(d.dueAt),
    waitUntil: toDate(d.waitUntil),
    messages: (d.messages ?? []).map((m: any) => ({ ...m, at: toDate(m.at) ?? new Date(0) })),
    answeredByRabbiId: d.answeredByRabbiId,
    answeredAt: toDate(d.answeredAt) ?? undefined,
    askerUnread: !!d.askerUnread,
    publishedShutId: d.publishedShutId ?? null,
    createdAt: toDate(d.createdAt) ?? new Date(0),
    lastActivityAt: toDate(d.lastActivityAt) ?? new Date(0),
  };
}

const newestFirst = (a: HalachaQuestion, b: HalachaQuestion) =>
  b.lastActivityAt.getTime() - a.lastActivityAt.getTime();

/** The signed-in account's own questions. Sorted here, so no index is needed. */
export function subscribeMyQuestions(uid: string, cb: (qs: HalachaQuestion[]) => void): () => void {
  return onSnapshot(query(collection(db, COL), where('askerUid', '==', uid)),
    (s) => cb(s.docs.map((d) => fromDoc(d.id, d.data())).sort(newestFirst)),
    () => cb([]));
}

/** Every question in the city — for its answering rabbis and the rabbis_manager. */
export function subscribeCityQuestions(cityId: string, cb: (qs: HalachaQuestion[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(query(collection(db, COL), where('cityId', '==', cityId)),
    (s) => cb(s.docs.map((d) => fromDoc(d.id, d.data())).sort(newestFirst)),
    (e) => { onError?.(e); cb([]); });
}

export function subscribeQuestion(id: string, cb: (q: HalachaQuestion | null) => void): () => void {
  return onSnapshot(doc(db, COL, id),
    (s) => cb(s.exists() ? fromDoc(s.id, s.data()) : null),
    () => cb(null));
}

export interface AskInput {
  cityId: string;
  topicId: string;
  text: string;
  minhag: ShutMinhag;
  publishConsent: boolean;
}

export async function askQuestion(input: AskInput): Promise<{ id: string; status: string; dueAt: Date | null }> {
  const call = httpsCallable<AskInput, { id: string; status: string; dueAt: number | null }>(fns(), 'askHalachaQuestion');
  const { data } = await call(input);
  return { ...data, dueAt: data.dueAt ? new Date(data.dueAt) : null };
}

export type QuestionAction =
  | { action: 'followUp'; text: string }
  | { action: 'markRead' }
  | { action: 'setConsent'; publishConsent: boolean }
  | { action: 'claim' }
  | { action: 'answer'; text: string }
  | { action: 'transfer'; rabbiId: string }
  | { action: 'setTopic'; topicId: string }
  | { action: 'publish'; question: string; answer: string; topicIds: string[]; tags: string[] }
  | { action: 'unpublish' };

export async function questionAction(questionId: string, a: QuestionAction): Promise<void> {
  await httpsCallable(fns(), 'halachaQuestionAction')({ questionId, ...a });
}

// ── The published archive ────────────────────────────────────────────────────

function entryFromDoc(id: string, d: Record<string, any>): ShutEntry {
  return {
    id, cityId: d.cityId, question: d.question ?? '', answer: d.answer ?? '',
    topicIds: d.topicIds ?? [], topicNames: d.topicNames ?? [], tags: d.tags ?? [],
    rabbiId: d.rabbiId ?? '', rabbiName: d.rabbiName ?? '',
    publishedAt: toDate(d.publishedAt) ?? new Date(0),
  };
}

/**
 * The city's whole archive, newest first. Loaded whole and searched on the
 * device (utils/shutSearch): Firestore has no text search, and a city's
 * archive is hundreds to a few thousand short entries.
 */
export function subscribeShutEntries(cityId: string, cb: (es: ShutEntry[]) => void): () => void {
  return onSnapshot(query(collection(db, 'shut'), where('cityId', '==', cityId)),
    (s) => cb(s.docs.map((d) => entryFromDoc(d.id, d.data()))
      .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())),
    () => cb([]));
}

export function subscribeShutEntry(id: string, cb: (e: ShutEntry | null) => void): () => void {
  return onSnapshot(doc(db, 'shut', id),
    (s) => cb(s.exists() ? entryFromDoc(s.id, s.data()) : null),
    () => cb(null));
}

// ── Settings ─────────────────────────────────────────────────────────────────

export const EMPTY_SHUT_SETTINGS: ShutSettings = {
  enabled: false, targetMinutes: 120, topics: [], rabbis: [], schedule: [],
};

/** A starting list for a city that has none; the manager edits it freely. */
export const DEFAULT_TOPICS = [
  'שבת', 'כשרות ובשר וחלב', 'תפילה וברכות', 'מועדים', 'טהרת המשפחה', 'אבלות',
  'בין אדם לחברו וממונות', 'חינוך ומשפחה',
];

export async function saveShutSettings(cityId: string, settings: ShutSettings): Promise<void> {
  // Firestore refuses undefined; drop the optional fields that are empty.
  // The map replaces the stored one whole, so a key left out is gone; a
  // deleteField() inside it would be refused (only top-level keys may hold one).
  const clean = JSON.parse(JSON.stringify(settings)) as ShutSettings;
  if (!clean.fallbackRabbiId) delete clean.fallbackRabbiId;
  await updateDoc(doc(db, 'cities', cityId), { shutSettings: clean });
}

/**
 * Makes an account answer as a rabbi on the list, or (rabbiId null) stops it.
 * Exactly the change the users rule's delegates() allows a rabbis_manager:
 * the halacha_rabbi role and its one array, nothing else.
 */
export async function linkRabbiAccount(user: AppUser, rabbiId: string | null): Promise<void> {
  const roles = (user.roles ?? [user.role]).filter((r) => r !== 'halacha_rabbi' && r !== 'user');
  const nextRoles = rabbiId ? [...roles, 'halacha_rabbi'] : roles;
  const update: Record<string, unknown> = {
    roles: nextRoles.length ? nextRoles : ['user'],
    halachaRabbiIds: rabbiId ? [rabbiId] : [],
  };
  // The singular field keeps a primary role; it may only become the operator role or fall back to 'user'.
  if (rabbiId && (user.role === 'user' || !user.role)) update.role = 'halacha_rabbi';
  if (!rabbiId && user.role === 'halacha_rabbi') update.role = 'user';
  await updateDoc(doc(db, 'users', user.uid), update);
}

/** "עד 18:30", "מחר מ-09:00" — when the asker can expect an answer. */
export function describeDue(q: Pick<HalachaQuestion, 'status' | 'dueAt' | 'waitUntil'>, now = new Date()): string | null {
  const at = q.status === 'waiting' ? q.waitUntil : q.dueAt;
  if (!at || q.status === 'answered') return null;
  const hm = at.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  // The day in Israel, like the time beside it: a phone set to another zone still reads it right.
  const ilDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const sameDay = (a: Date, b: Date) => ilDay(a) === ilDay(b);
  const tomorrow = new Date(now.getTime() + 86400_000);
  const day = sameDay(at, now) ? '' : sameDay(at, tomorrow) ? 'מחר ' :
    `${at.toLocaleDateString('he-IL', { weekday: 'long', timeZone: 'Asia/Jerusalem' })} `;
  return q.status === 'waiting' ? `${day}מ-${hm}` : `${day}עד ${hm}`;
}
