import {
  collection, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, Timestamp, deleteField,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import app, { db } from './firebase';
import {
  AppUser, HalachaQuestion, ShutAskerDisplay, ShutEntry, ShutNationalConfig, ShutSettings, ShutTopic,
} from '../types';

/**
 * The שו"ת section. Questions are read here and changed only through the
 * server (functions/src/shut.ts), which routes them by topic and shift and
 * sends the notifications. See docs/shut-plan.md and docs/shut-national-plan.md.
 *
 * A desk is a city that switched the section on (cities/{id}.shutSettings) or
 * קהילה's national team (config/shut.kehila); KEHILA is the latter's id.
 */

export const KEHILA = 'kehila';

const fns = () => getFunctions(app, 'europe-west1');
const COL = 'halachaQuestions';

const toDate = (v: unknown): Date | null =>
  v instanceof Timestamp ? v.toDate() : v instanceof Date ? v : null;

function fromDoc(id: string, d: Record<string, any>): HalachaQuestion {
  return {
    id,
    cityId: d.cityId,
    askerUid: d.askerUid,
    deskId: d.deskId ?? d.cityId,
    desks: d.desks ?? [d.cityId],
    topicId: d.topicId ?? 'other',
    minhag: d.minhag,
    shitaId: d.shitaId,
    askerDisplay: d.askerDisplay,
    parentShutId: d.parentShutId ?? null,
    answeredDeskId: d.answeredDeskId,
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

/**
 * Every question that went through a desk — a city's (its rabbis and the
 * rabbis_manager) or קהילה's. The read rule admits by `desks`, so the query
 * asks by it too.
 */
export function subscribeDeskQuestions(deskId: string, cb: (qs: HalachaQuestion[]) => void, onError?: (e: Error) => void): () => void {
  return onSnapshot(query(collection(db, COL), where('desks', 'array-contains', deskId)),
    (s) => cb(s.docs.map((d) => fromDoc(d.id, d.data())).sort(newestFirst)),
    (e) => { onError?.(e); cb([]); });
}

export function subscribeQuestion(id: string, cb: (q: HalachaQuestion | null) => void): () => void {
  return onSnapshot(doc(db, COL, id),
    (s) => cb(s.exists() ? fromDoc(s.id, s.data()) : null),
    () => cb(null));
}

export interface AskInput {
  /** The city the app shows; the server prefers the asker's home city. */
  cityId: string;
  /** '' with parentShutId: the answer's own topic. */
  topicId: string;
  text: string;
  /** A tradition from config/shut.shitot, or 'any'. */
  shitaId: string;
  askerDisplay: ShutAskerDisplay;
  publishConsent: boolean;
  /** A follow-up asked on a published answer. */
  parentShutId?: string;
}

export interface AskResult { id: string; status: string; deskId?: string; dueAt: Date | null }

export async function askQuestion(input: AskInput): Promise<AskResult> {
  const call = httpsCallable<AskInput, { id: string; status: string; deskId?: string; dueAt: number | null }>(fns(), 'askHalachaQuestion');
  const { data } = await call(input);
  return { ...data, dueAt: data.dueAt ? new Date(data.dueAt) : null };
}

/** An archived answer that may already answer a question about to be sent. */
export interface SimilarShut {
  id: string; question: string; answer: string; rabbiName: string; deskLabel: string;
  cityName: string; topicNames: string[]; shitaName: string | null; parentId: string | null;
}

/**
 * Archived answers to the same question (word search, then Claude Haiku).
 * Never in the way: any failure is "nothing similar".
 */
export async function findSimilarShut(text: string, topicId: string): Promise<SimilarShut[]> {
  try {
    const call = httpsCallable<{ text: string; topicId: string }, { matches: SimilarShut[] }>(fns(), 'findSimilarShut', { timeout: 25_000 });
    const { data } = await call({ text, topicId });
    return Array.isArray(data?.matches) ? data.matches : [];
  } catch {
    return [];
  }
}

export type QuestionAction =
  | { action: 'followUp'; text: string }
  | { action: 'markRead' }
  | { action: 'setConsent'; publishConsent: boolean }
  | { action: 'setDisplay'; askerDisplay: ShutAskerDisplay }
  | { action: 'claim' }
  | { action: 'answer'; text: string }
  /** deskId: KEHILA to pass it to קהילה's team; absent = the question's desk. */
  | { action: 'transfer'; rabbiId: string; deskId?: string }
  | { action: 'setTopic'; topicId: string }
  | { action: 'publish'; question: string; answer: string; topicIds: string[]; tags: string[]; askerDisplay?: ShutAskerDisplay }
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
    cityName: d.cityName ?? '', askerLabel: d.askerLabel ?? '',
    askerDisplay: d.askerDisplay, rabbiDisplay: d.rabbiDisplay,
    shitaId: d.shitaId ?? null, shitaName: d.shitaName ?? null,
    deskId: d.deskId ?? d.cityId, deskLabel: d.deskLabel ?? '', parentId: d.parentId ?? null,
    publishedAt: toDate(d.publishedAt) ?? new Date(0),
  };
}

/**
 * The whole archive, every city's, newest first. Loaded whole and searched on
 * the device (utils/shutSearch): Firestore has no text search, and the archive
 * is a few thousand short entries. Past that, phase D's server search takes over.
 */
export function subscribeShutEntries(cb: (es: ShutEntry[]) => void): () => void {
  return onSnapshot(collection(db, 'shut'),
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

export const EMPTY_SHUT_CONFIG: ShutNationalConfig = {
  topics: [], shitot: [], kehilaRabbis: [], kehila: EMPTY_SHUT_SETTINGS,
};

function configFromDoc(d: Record<string, any> | undefined): ShutNationalConfig {
  return {
    topics: d?.topics ?? [], shitot: d?.shitot ?? [], kehilaRabbis: d?.kehilaRabbis ?? [],
    kehila: { ...EMPTY_SHUT_SETTINGS, ...(d?.kehila ?? {}) },
  };
}

/** config/shut: the national topics and traditions, and קהילה's desk. Public. */
export function subscribeShutConfig(cb: (c: ShutNationalConfig) => void): () => void {
  return onSnapshot(doc(db, 'config', 'shut'), (s) => cb(configFromDoc(s.data())), () => cb(EMPTY_SHUT_CONFIG));
}

/** Firestore refuses undefined; a desk's map is stored whole, so drop empty optional keys. */
function cleanSettings(settings: ShutSettings): ShutSettings {
  const clean = JSON.parse(JSON.stringify(settings)) as ShutSettings;
  if (!clean.fallbackRabbiId) delete clean.fallbackRabbiId;
  return clean;
}

export async function saveShutSettings(cityId: string, settings: ShutSettings): Promise<void> {
  // The map replaces the stored one whole, so a key left out is gone; a
  // deleteField() inside it would be refused (only top-level keys may hold one).
  // Topics are national now (config/shut): a city keeps none of its own.
  await updateDoc(doc(db, 'cities', cityId), { shutSettings: { ...cleanSettings(settings), topics: [] } });
}

/** The super_admin's save of config/shut (the rule allows only these keys). */
export async function saveShutConfig(cfg: ShutNationalConfig, uid: string): Promise<void> {
  const clean = JSON.parse(JSON.stringify(cfg)) as ShutNationalConfig;
  await setDoc(doc(db, 'config', 'shut'), {
    topics: clean.topics, shitot: clean.shitot, kehilaRabbis: clean.kehilaRabbis,
    kehila: { ...cleanSettings(clean.kehila), topics: [] },
    updatedAt: serverTimestamp(), updatedBy: uid,
  });
}

/** The accounts that answer as קהילה's rabbis. */
export async function getKehilaRabbiAccounts(): Promise<AppUser[]> {
  const snap = await getDocs(query(collection(db, 'users'), where('kehilaRabbiId', '!=', '')));
  return snap.docs.map((d) => ({ ...d.data(), uid: d.id }) as AppUser);
}

/** Makes an account answer as one of קהילה's rabbis, or stops it. A super_admin only. */
export async function linkKehilaRabbi(uid: string, rabbiId: string | null): Promise<void> {
  await updateDoc(doc(db, 'users', uid), { kehilaRabbiId: rabbiId ?? deleteField() });
}

/** The desks an account answers or manages at: its city's, and קהילה's. */
export function myShutDesks(user: AppUser | null | undefined, readsCity: boolean): { deskId: string; rabbiId?: string }[] {
  const out: { deskId: string; rabbiId?: string }[] = [];
  if (readsCity && user?.homeCityId) out.push({ deskId: user.homeCityId, rabbiId: user.halachaRabbiIds?.[0] });
  if (user?.kehilaRabbiId) out.push({ deskId: KEHILA, rabbiId: user.kehilaRabbiId });
  return out;
}

export const topicById = (topics: ShutTopic[] | undefined, id: string) => topics?.find((t) => t.id === id);

const DISPLAY_RANK: Record<ShutAskerDisplay, number> = { anon: 0, initials: 1, name: 2 };
/** The more private of two choices — what is published. */
export const leastDisplay = (a: ShutAskerDisplay, b: ShutAskerDisplay) => (DISPLAY_RANK[a] <= DISPLAY_RANK[b] ? a : b);

/** As the server writes it (askerLabel in functions/src/shut.ts): "יצחק כ. מנתיבות". */
export function askerLabelPreview(displayName: string, cityName: string, display: ShutAskerDisplay): string {
  if (display === 'anon') return '';
  const parts = displayName.split(/\s+/).filter((p) => p && !p.includes('@'));
  if (!parts.length) return '';
  const from = cityName ? ` מ${cityName}` : '';
  if (display === 'initials') return `${parts.map((p) => `${p[0]}.`).join('')}${from}`;
  return `${parts[0]}${parts.length > 1 ? ` ${parts[parts.length - 1][0]}.` : ''}${from}`;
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
