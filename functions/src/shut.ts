/**
 * The שו"ת section: questions of halacha from residents to the city's rabbis.
 *
 * Clients only read halachaQuestions (firestore.rules); asking, answering and
 * every change of hands happen here, because each one routes the question —
 * by topic and by shift (shutRouting.ts) — and notifies someone whose device
 * token no client may read. See docs/shut-plan.md.
 *
 * The push function is passed in, as community.ts does, so this file does not
 * import index.ts, which exports it.
 */
import { onCall, HttpsError, CallableRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import * as admin from 'firebase-admin';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { isShabbatOrYomTov } from './quietTime';
import {
  ShutSettings, anyShiftNow, nextInChain, nextShiftStart, onDutyNow, pickRabbi,
} from './shutRouting';

const REGION = 'europe-west1';
const MAX_TEXT = 3000;
const MAX_MESSAGES = 30;
const DAILY_LIMIT = 5;
const MINHAGIM = ['sefaradi', 'ashkenazi', 'teimani', 'chabad', 'any'];

type Push = (uids: string[], title: string, body: string, data: Record<string, unknown>) => Promise<number>;

const db = () => admin.firestore();
const questions = () => db().collection('halachaQuestions');
/** The published archive: public, and holding nothing that leads to the asker. */
const published = () => db().collection('shut');

interface QuestionDoc {
  cityId: string;
  askerUid: string;
  topicId: string;
  status: 'waiting' | 'assigned' | 'answered';
  assignedRabbiId: string | null;
  backupRabbiId?: string | null;
  tried?: string[];
  reminded?: boolean;
  claimedAt: Timestamp | null;
  dueAt: Timestamp | null;
  waitUntil: Timestamp | null;
  messages: Record<string, unknown>[];
  answeredByRabbiId?: string;
  publishConsent?: boolean;
  publishedShutId?: string | null;
}

interface CityContext {
  settings: ShutSettings;
  /** rabbiId → the accounts that answer as that rabbi. */
  uids: Map<string, string[]>;
  linked: Set<string>;
  names: Map<string, string>;
}

function cleanSettings(raw: unknown): ShutSettings | null {
  const s = raw as Partial<ShutSettings> | undefined;
  if (!s?.enabled) return null;
  return {
    enabled: true,
    targetMinutes: Math.max(5, Number(s.targetMinutes) || 120),
    topics: Array.isArray(s.topics) ? s.topics : [],
    rabbis: Array.isArray(s.rabbis) ? s.rabbis : [],
    schedule: Array.isArray(s.schedule) ? s.schedule : [],
    fallbackRabbiId: s.fallbackRabbiId,
  };
}

async function loadCity(cityId: string): Promise<CityContext | null> {
  const [city, users] = await Promise.all([
    db().collection('cities').doc(cityId).get(),
    db().collection('users').where('homeCityId', '==', cityId)
      .where('roles', 'array-contains', 'halacha_rabbi').get(),
  ]);
  const settings = cleanSettings(city.data()?.shutSettings);
  if (!settings) return null;
  const names = new Map<string, string>();
  for (const r of (city.data()?.halachaRabbis ?? []) as { id: string; name: string }[]) names.set(r.id, r.name);
  const uids = new Map<string, string[]>();
  users.forEach((u) => {
    for (const rabbiId of (u.data().halachaRabbiIds ?? []) as string[]) {
      if (!names.has(rabbiId)) continue;
      uids.set(rabbiId, [...(uids.get(rabbiId) ?? []), u.id]);
    }
  });
  return { settings, uids, linked: new Set(uids.keys()), names };
}

const topicName = (ctx: CityContext, topicId: string) =>
  ctx.settings.topics.find((t) => t.id === topicId)?.name ?? 'אחר';
const isSensitive = (ctx: CityContext, topicId: string) =>
  !!ctx.settings.topics.find((t) => t.id === topicId)?.sensitive;

const openData = (id: string) => ({ screen: 'HalachaQuestion', params: { questionId: id } });

/** The first moment, from now, that is not Shabbat or Yom Tov. */
function quietEnd(now: Date): Date {
  let t = now.getTime();
  for (let i = 0; i < 4 * 24 * 3; i++) {
    if (!isShabbatOrYomTov(new Date(t))) return new Date(t);
    t += 15 * 60_000;
  }
  return new Date(t);
}

async function openCounts(cityId: string): Promise<Map<string, number>> {
  const snap = await questions().where('cityId', '==', cityId).where('status', '==', 'assigned').get();
  const out = new Map<string, number>();
  snap.forEach((d) => {
    const r = d.data().assignedRabbiId as string | null;
    if (r) out.set(r, (out.get(r) ?? 0) + 1);
  });
  return out;
}

const stateRef = (cityId: string) => db().collection('shutState').doc(cityId);

/**
 * Where a question goes now: an on-duty rabbi for its topic, or a wait for
 * the next shift that can take it. Returns the fields to write and who to tell.
 */
async function route(ctx: CityContext, cityId: string, topicId: string, now: Date, exclude: string[] = []): Promise<{
  fields: Record<string, unknown>; notify: string | null;
}> {
  const quiet = isShabbatOrYomTov(now);
  const target = ctx.settings.targetMinutes * 60_000;
  const linked = new Set([...ctx.linked].filter((r) => !exclude.includes(r)));
  if (!quiet) {
    const [counts, state] = await Promise.all([openCounts(cityId), stateRef(cityId).get()]);
    const chosen = pickRabbi(onDutyNow(ctx.settings, topicId, now, linked), counts, state.data()?.lastAssigned ?? {});
    if (chosen) return { fields: assignFields(chosen.rabbiId, chosen.backupRabbiId ?? null, now, target, [chosen.rabbiId]), notify: chosen.rabbiId };
  }
  const start = ctx.settings.schedule.length
    ? nextShiftStart(ctx.settings, topicId, now, linked, isShabbatOrYomTov)
    : (linked.size ? quietEnd(now) : null);
  if (start) {
    return {
      fields: {
        status: 'waiting', assignedRabbiId: null, backupRabbiId: null, claimedAt: null,
        waitUntil: Timestamp.fromDate(start), dueAt: Timestamp.fromMillis(start.getTime() + target),
      },
      notify: null,
    };
  }
  // No shift ever takes this topic: the city's rabbi, if there is one to tell.
  const fallback = ctx.settings.fallbackRabbiId;
  if (!quiet && fallback && linked.has(fallback)) {
    return { fields: assignFields(fallback, null, now, target, [fallback]), notify: fallback };
  }
  return {
    fields: { status: 'waiting', assignedRabbiId: null, backupRabbiId: null, claimedAt: null, waitUntil: null, dueAt: null },
    notify: null,
  };
}

function assignFields(rabbiId: string, backupRabbiId: string | null, now: Date, target: number, tried: string[]) {
  return {
    status: 'assigned', assignedRabbiId: rabbiId, backupRabbiId, claimedAt: null, waitUntil: null,
    assignedAt: Timestamp.fromDate(now), dueAt: Timestamp.fromMillis(now.getTime() + target),
    tried, reminded: false,
  };
}

async function notifyRabbi(push: Push, ctx: CityContext, cityId: string, rabbiId: string, questionId: string, topicId: string, reminder = false) {
  const uids = ctx.uids.get(rabbiId) ?? [];
  if (!uids.length) return;
  await stateRef(cityId).set({ lastAssigned: { [rabbiId]: Date.now() } }, { merge: true });
  const title = reminder ? 'תזכורת: שאלה ממתינה לתשובה' : 'שאלה חדשה בהלכה';
  const body = isSensitive(ctx, topicId) ? 'שאלה ממתינה לך באפליקציה' : `נושא: ${topicName(ctx, topicId)}`;
  await push(uids, title, body, openData(questionId)).catch((e) => logger.warn('shut push failed', e));
}

function text(v: unknown, max = MAX_TEXT): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

async function caller(request: CallableRequest) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'יש להתחבר.');
  const me = (await db().collection('users').doc(uid).get()).data() ?? {};
  const roles: string[] = me.roles ?? [me.role ?? 'user'];
  return { uid, me, roles, isAnonymous: request.auth?.token?.firebase?.sign_in_provider === 'anonymous' };
}

export function shutFunctions(push: Push) {
  const askHalachaQuestion = onCall({ region: REGION }, async (request) => {
    const { uid, isAnonymous } = await caller(request);
    if (isAnonymous) throw new HttpsError('permission-denied', 'כדי לשאול צריך להתחבר עם חשבון.');
    const d = (request.data ?? {}) as Record<string, unknown>;
    const cityId = text(d.cityId, 128);
    const body = text(d.text);
    const minhag = MINHAGIM.includes(d.minhag as string) ? d.minhag as string : 'any';
    if (!cityId || body.length < 5) throw new HttpsError('invalid-argument', 'השאלה קצרה מדי.');

    const ctx = await loadCity(cityId);
    if (!ctx) throw new HttpsError('failed-precondition', 'מדור השו"ת אינו פעיל בעיר זו.');
    const topicId = text(d.topicId, 64);
    if (ctx.settings.topics.length && topicId !== 'other' && !ctx.settings.topics.some((t) => t.id === topicId)) {
      throw new HttpsError('invalid-argument', 'יש לבחור נושא.');
    }

    const recent = await questions().where('askerUid', '==', uid).get();
    const dayAgo = Date.now() - 24 * 3600_000;
    if (recent.docs.filter((q) => ((q.data().createdAt as Timestamp | undefined)?.toMillis() ?? 0) > dayAgo).length >= DAILY_LIMIT) {
      throw new HttpsError('resource-exhausted', 'אפשר לשלוח עד 5 שאלות ביום.');
    }

    const now = new Date();
    const ref = questions().doc();
    const { fields, notify } = await route(ctx, cityId, topicId || 'other', now);
    await ref.set({
      cityId, askerUid: uid, topicId: topicId || 'other', minhag,
      publishConsent: d.publishConsent !== false,
      messages: [{ from: 'asker', text: body, at: Timestamp.fromDate(now) }],
      askerUnread: false, escalations: [],
      createdAt: Timestamp.fromDate(now), lastActivityAt: Timestamp.fromDate(now),
      ...fields,
    });
    if (notify) await notifyRabbi(push, ctx, cityId, notify, ref.id, topicId || 'other');
    const due = fields.dueAt as Timestamp | null;
    return { id: ref.id, status: fields.status, dueAt: due ? due.toMillis() : null };
  });

  const halachaQuestionAction = onCall({ region: REGION }, async (request) => {
    const { uid, me, roles } = await caller(request);
    const d = (request.data ?? {}) as Record<string, unknown>;
    const id = text(d.questionId, 128);
    const action = d.action as string;
    if (!id) throw new HttpsError('invalid-argument', 'חסרה שאלה.');
    const ref = questions().doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError('not-found', 'השאלה לא נמצאה.');
    const q = snap.data() as QuestionDoc;
    const now = new Date();
    const at = Timestamp.fromDate(now);

    // ── The asker ──
    if (q.askerUid === uid && ['followUp', 'markRead', 'setConsent'].includes(action)) {
      if (action === 'markRead') { await ref.update({ askerUnread: false }); return { ok: true }; }
      if (action === 'setConsent') {
        const consent = d.publishConsent === true;
        // Taking consent back takes the question out of the archive at once.
        if (!consent && q.publishedShutId) await published().doc(q.publishedShutId).delete().catch(() => undefined);
        await ref.update({ publishConsent: consent, ...(consent ? {} : { publishedShutId: null }) });
        return { ok: true };
      }
      const body = text(d.text);
      if (body.length < 2) throw new HttpsError('invalid-argument', 'ההודעה ריקה.');
      if (q.messages.length >= MAX_MESSAGES) throw new HttpsError('resource-exhausted', 'השרשור ארוך מדי. אפשר לשלוח שאלה חדשה.');
      const update: Record<string, unknown> = {
        messages: FieldValue.arrayUnion({ from: 'asker', text: body, at }), lastActivityAt: at,
      };
      let notify: string | null = null;
      const ctx = await loadCity(q.cityId);
      // A follow-up to an answer goes back to the rabbi who answered.
      if (q.status === 'answered' && ctx) {
        const back = q.answeredByRabbiId && ctx.linked.has(q.answeredByRabbiId) ? q.answeredByRabbiId : null;
        if (back) {
          Object.assign(update, assignFields(back, null, now, ctx.settings.targetMinutes * 60_000, [back]));
          notify = back;
        } else {
          Object.assign(update, (await route(ctx, q.cityId, q.topicId, now)).fields);
        }
      }
      await ref.update(update);
      if (notify && ctx) await notifyRabbi(push, ctx, q.cityId, notify, id, q.topicId);
      return { ok: true };
    }

    // ── A rabbi, or the rabbis_manager ──
    const inCity = me.homeCityId === q.cityId;
    const isRabbi = inCity && roles.includes('halacha_rabbi');
    const isManager = inCity && roles.includes('rabbis_manager');
    if (!isRabbi && !isManager) throw new HttpsError('permission-denied', 'אין הרשאה.');
    const myRabbiId: string | undefined = isRabbi ? (me.halachaRabbiIds ?? [])[0] : undefined;
    const ctx = await loadCity(q.cityId);
    if (!ctx) throw new HttpsError('failed-precondition', 'מדור השו"ת אינו פעיל.');

    switch (action) {
      case 'claim': {
        if (!myRabbiId || q.status === 'answered') throw new HttpsError('failed-precondition', 'אי אפשר לקחת שאלה זו.');
        await ref.update({
          status: 'assigned', assignedRabbiId: myRabbiId, claimedAt: at, waitUntil: null,
          escalations: FieldValue.arrayUnion({ rabbiId: myRabbiId, at, reason: 'claim' }),
        });
        return { ok: true };
      }
      case 'answer': {
        if (!myRabbiId) throw new HttpsError('permission-denied', 'החשבון אינו מקושר לרב ברשימה.');
        const body = text(d.text);
        if (body.length < 2) throw new HttpsError('invalid-argument', 'התשובה ריקה.');
        await ref.update({
          messages: FieldValue.arrayUnion({ from: 'rabbi', text: body, at, rabbiId: myRabbiId, rabbiName: ctx.names.get(myRabbiId) ?? '' }),
          status: 'answered', assignedRabbiId: myRabbiId, answeredByRabbiId: myRabbiId, answeredAt: at,
          dueAt: null, waitUntil: null, claimedAt: null, askerUnread: true, lastActivityAt: at,
        });
        const asker = await push([q.askerUid], 'התקבלה תשובה לשאלתך', 'הקש כדי לקרוא את התשובה', openData(id))
          .catch((e) => { logger.warn('shut asker push failed', e); return 0; });
        return { ok: true, notified: asker > 0 };
      }
      case 'transfer': {
        const to = text(d.rabbiId, 64);
        if (!ctx.linked.has(to)) throw new HttpsError('invalid-argument', 'לרב הזה אין חשבון מקושר.');
        if (q.status === 'answered') throw new HttpsError('failed-precondition', 'השאלה כבר נענתה.');
        await ref.update({
          ...assignFields(to, null, now, ctx.settings.targetMinutes * 60_000, [...(q.tried ?? []), to]),
          escalations: FieldValue.arrayUnion({ rabbiId: to, at, reason: 'transfer' }),
        });
        await notifyRabbi(push, ctx, q.cityId, to, id, q.topicId);
        return { ok: true };
      }
      case 'setTopic': {
        const topicId = text(d.topicId, 64);
        if (topicId !== 'other' && !ctx.settings.topics.some((t) => t.id === topicId)) {
          throw new HttpsError('invalid-argument', 'נושא לא מוכר.');
        }
        if (q.status === 'answered') { await ref.update({ topicId }); return { ok: true }; }
        // A new topic is routed afresh, away from whoever has it now.
        const exclude = q.assignedRabbiId ? [q.assignedRabbiId] : [];
        let r = await route(ctx, q.cityId, topicId, now, exclude);
        if (!r.notify && r.fields.status === 'waiting' && !r.fields.waitUntil) r = await route(ctx, q.cityId, topicId, now);
        await ref.update({ topicId, ...r.fields });
        if (r.notify) await notifyRabbi(push, ctx, q.cityId, r.notify, id, topicId);
        return { ok: true };
      }
      case 'publish': {
        // The rabbi publishes a version he worded himself: never the asker's
        // text as sent, and only with the asker's consent.
        if (!myRabbiId) throw new HttpsError('permission-denied', 'החשבון אינו מקושר לרב ברשימה.');
        if (q.status !== 'answered') throw new HttpsError('failed-precondition', 'אפשר לפרסם רק שאלה שנענתה.');
        if (!q.publishConsent) throw new HttpsError('failed-precondition', 'השואל לא הסכים לפרסום.');
        const question = text(d.question, 4000);
        const answer = text(d.answer, 8000);
        if (question.length < 5 || answer.length < 2) throw new HttpsError('invalid-argument', 'חסר נוסח לשאלה או לתשובה.');
        const known = new Set(ctx.settings.topics.map((t) => t.id));
        const topicIds = (Array.isArray(d.topicIds) ? d.topicIds : [q.topicId])
          .filter((t): t is string => typeof t === 'string' && known.has(t)).slice(0, 5);
        const tags = (Array.isArray(d.tags) ? d.tags : [])
          .map((t) => text(t, 40)).filter(Boolean).slice(0, 12);
        const answeredBy = q.answeredByRabbiId ?? myRabbiId;
        const entryRef = q.publishedShutId ? published().doc(q.publishedShutId) : published().doc();
        const existing = q.publishedShutId ? await entryRef.get() : null;
        await entryRef.set({
          cityId: q.cityId, question, answer, topicIds,
          topicNames: topicIds.map((id) => ctx.settings.topics.find((t) => t.id === id)?.name ?? ''),
          tags, rabbiId: answeredBy, rabbiName: ctx.names.get(answeredBy) ?? '',
          publishedBy: myRabbiId,
          publishedAt: existing?.exists ? existing.data()?.publishedAt ?? at : at,
          updatedAt: at,
        });
        await ref.update({ publishedShutId: entryRef.id });
        return { ok: true, id: entryRef.id };
      }
      case 'unpublish': {
        if (!q.publishedShutId) return { ok: true };
        await published().doc(q.publishedShutId).delete();
        await ref.update({ publishedShutId: null });
        return { ok: true };
      }
      default:
        throw new HttpsError('invalid-argument', 'פעולה לא מוכרת.');
    }
  });

  /**
   * Every five minutes: hand waiting questions to the shift that has started,
   * and move overdue ones down the chain. Nothing moves on Shabbat or Yom Tov,
   * and nothing is escalated while no shift is running (at night).
   */
  const shutTick = onSchedule({ schedule: 'every 5 minutes', region: REGION, timeZone: 'Asia/Jerusalem' }, async () => {
    const now = new Date();
    if (isShabbatOrYomTov(now)) return;
    const [waiting, assigned] = await Promise.all([
      questions().where('status', '==', 'waiting').get(),
      questions().where('status', '==', 'assigned').get(),
    ]);
    const cities = new Map<string, CityContext | null>();
    const ctxFor = async (cityId: string) => {
      if (!cities.has(cityId)) cities.set(cityId, await loadCity(cityId));
      return cities.get(cityId) ?? null;
    };

    for (const doc of waiting.docs) {
      const q = doc.data() as QuestionDoc;
      if (q.waitUntil && q.waitUntil.toMillis() > now.getTime()) continue;
      const ctx = await ctxFor(q.cityId);
      if (!ctx) continue;
      const { fields, notify } = await route(ctx, q.cityId, q.topicId, now);
      await doc.ref.update(fields);
      if (notify) await notifyRabbi(push, ctx, q.cityId, notify, doc.id, q.topicId);
    }

    for (const doc of assigned.docs) {
      const q = doc.data() as QuestionDoc;
      if (q.claimedAt || !q.dueAt || q.dueAt.toMillis() > now.getTime()) continue;
      const ctx = await ctxFor(q.cityId);
      if (!ctx || !anyShiftNow(ctx.settings, now)) continue;
      const tried = q.tried ?? (q.assignedRabbiId ? [q.assignedRabbiId] : []);
      const next = nextInChain(ctx.settings, q.topicId, now, ctx.linked, tried, q.backupRabbiId ?? undefined);
      if (next) {
        await doc.ref.update({
          ...assignFields(next, null, now, ctx.settings.targetMinutes * 60_000, [...tried, next]),
          escalations: FieldValue.arrayUnion({ rabbiId: next, at: Timestamp.fromDate(now), reason: 'overdue' }),
        });
        await notifyRabbi(push, ctx, q.cityId, next, doc.id, q.topicId);
      } else if (!q.reminded && q.assignedRabbiId) {
        // The chain has ended: one reminder to whoever holds it, then quiet.
        await doc.ref.update({ reminded: true, dueAt: null });
        await notifyRabbi(push, ctx, q.cityId, q.assignedRabbiId, doc.id, q.topicId, true);
      }
    }
  });

  return { askHalachaQuestion, halachaQuestionAction, shutTick };
}
