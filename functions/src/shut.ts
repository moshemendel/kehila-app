/**
 * The שו"ת section: questions of halacha from every user of the app.
 *
 * Two kinds of "desk" answer them: a city's own rabbis (cities/{id}
 * .shutSettings, where the city switched the section on) and קהילה's national
 * team (config/shut). A question goes to the asker's city while it has a rabbi
 * on shift who fits, and otherwise to the national team; a rabbi who rules by
 * the tradition the asker asked by (shita) comes before one who does not,
 * across desks. See docs/shut-national-plan.md.
 *
 * Clients only read halachaQuestions (firestore.rules); asking, answering and
 * every change of hands happen here, because each one routes the question
 * (shutRouting.ts) and notifies someone whose device token no client may read.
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
  ShutRabbi, ShutSettings, ShutShita, ShutTopic,
  anyShiftNow, knowsShita, nextInChain, nextShiftStart, onDutyNow, pickRabbi,
} from './shutRouting';

const REGION = 'europe-west1';
const MAX_TEXT = 3000;
const MAX_MESSAGES = 30;
const DAILY_LIMIT = 5;
/** The national desk's id, where a city's id would be. */
export const KEHILA = 'kehila';
/** How the asker appears on a published answer, least revealing first. */
const DISPLAYS = ['anon', 'initials', 'name'] as const;
type Display = typeof DISPLAYS[number];
/** The app before the shitot list sent a minhag; the same choice, by id. */
const MINHAG_TO_SHITA: Record<string, string> = {
  sefaradi: 'sefaradi-yy', ashkenazi: 'ashkenazi', teimani: 'teimani', chabad: 'chabad',
};

type Push = (uids: string[], title: string, body: string, data: Record<string, unknown>) => Promise<number>;

const db = () => admin.firestore();
const questions = () => db().collection('halachaQuestions');
/** The published archive: public, shared by every city. */
const published = () => db().collection('shut');

interface QuestionDoc {
  /** The asker's home city when they asked; '' when they had none. */
  cityId: string;
  /** The desk that holds the question now, and every desk it has been at. */
  deskId: string;
  desks?: string[];
  askerUid: string;
  topicId: string;
  shitaId?: string;
  askerDisplay?: Display;
  status: 'waiting' | 'assigned' | 'answered';
  assignedRabbiId: string | null;
  backupRabbiId?: string | null;
  /** "deskId/rabbiId" of everyone the question has gone to. */
  tried?: string[];
  reminded?: boolean;
  claimedAt: Timestamp | null;
  dueAt: Timestamp | null;
  waitUntil: Timestamp | null;
  messages: Record<string, unknown>[];
  answeredByRabbiId?: string;
  answeredDeskId?: string;
  publishConsent?: boolean;
  publishedShutId?: string | null;
  /** A follow-up asked on a published answer (shut/{id}). */
  parentShutId?: string | null;
  /** Given straight to the rabbi of the parent answer, outside the shifts. */
  viaParent?: boolean;
}

interface Desk {
  id: string;
  /** The city's name, or קהילה. */
  label: string;
  settings: ShutSettings;
  /** rabbiId → the accounts that answer as that rabbi. */
  uids: Map<string, string[]>;
  linked: Set<string>;
  names: Map<string, string>;
}

interface National {
  topics: ShutTopic[];
  shitot: ShutShita[];
  kehila: Desk | null;
}

const key = (deskId: string, rabbiId: string) => `${deskId}/${rabbiId}`;

function cleanSettings(raw: unknown, topics: ShutTopic[]): ShutSettings | null {
  const s = raw as Partial<ShutSettings> | undefined;
  if (!s?.enabled) return null;
  return {
    enabled: true,
    targetMinutes: Math.max(5, Number(s.targetMinutes) || 120),
    topics,
    rabbis: Array.isArray(s.rabbis) ? s.rabbis as ShutRabbi[] : [],
    schedule: Array.isArray(s.schedule) ? s.schedule : [],
    fallbackRabbiId: s.fallbackRabbiId,
  };
}

async function loadNational(): Promise<National> {
  const doc = (await db().doc('config/shut').get()).data() ?? {};
  const topics: ShutTopic[] = Array.isArray(doc.topics) ? doc.topics : [];
  const shitot: ShutShita[] = Array.isArray(doc.shitot) ? doc.shitot : [];
  const settings = cleanSettings(doc.kehila, topics);
  if (!settings) return { topics, shitot, kehila: null };
  const names = new Map<string, string>();
  for (const r of (doc.kehilaRabbis ?? []) as { id: string; name: string }[]) names.set(r.id, r.name);
  const ids = [...names.keys()];
  const uids = new Map<string, string[]>();
  for (let i = 0; i < ids.length; i += 30) {
    const snap = await db().collection('users').where('kehilaRabbiId', 'in', ids.slice(i, i + 30)).get();
    snap.forEach((u) => {
      const r = u.data().kehilaRabbiId as string;
      uids.set(r, [...(uids.get(r) ?? []), u.id]);
    });
  }
  return { topics, shitot, kehila: { id: KEHILA, label: 'קהילה', settings, uids, linked: new Set(uids.keys()), names } };
}

async function loadCityDesk(cityId: string, nat: National): Promise<Desk | null> {
  const [city, users] = await Promise.all([
    db().collection('cities').doc(cityId).get(),
    db().collection('users').where('homeCityId', '==', cityId)
      .where('roles', 'array-contains', 'halacha_rabbi').get(),
  ]);
  const settings = cleanSettings(city.data()?.shutSettings, nat.topics);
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
  return { id: cityId, label: city.data()?.name ?? '', settings, uids, linked: new Set(uids.keys()), names };
}

/** What one call (or one tick) has loaded: the national config and the desks. */
class Ctx {
  private desks = new Map<string, Promise<Desk | null>>();
  private cityNames = new Map<string, Promise<string>>();
  private constructor(readonly nat: National) {}
  static async load() { return new Ctx(await loadNational()); }

  desk(id: string | undefined | null): Promise<Desk | null> {
    if (!id) return Promise.resolve(null);
    if (id === KEHILA) return Promise.resolve(this.nat.kehila);
    if (!this.desks.has(id)) this.desks.set(id, loadCityDesk(id, this.nat));
    return this.desks.get(id)!;
  }

  cityName(id: string | undefined | null): Promise<string> {
    if (!id) return Promise.resolve('');
    if (!this.cityNames.has(id)) {
      this.cityNames.set(id, db().collection('cities').doc(id).get().then((c) => (c.data()?.name as string) ?? ''));
    }
    return this.cityNames.get(id)!;
  }

  topic(id: string) { return this.nat.topics.find((t) => t.id === id); }
  shita(id: string | undefined) { return id ? this.nat.shitot.find((s) => s.id === id) : undefined; }
}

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

async function openCounts(deskId: string): Promise<Map<string, number>> {
  const snap = await questions().where('deskId', '==', deskId).where('status', '==', 'assigned').get();
  const out = new Map<string, number>();
  snap.forEach((d) => {
    const r = d.data().assignedRabbiId as string | null;
    if (r) out.set(r, (out.get(r) ?? 0) + 1);
  });
  return out;
}

const stateRef = (deskId: string) => db().collection('shutState').doc(deskId);

interface Routed { desk: Desk | null; fields: Record<string, unknown>; notify: string | null }

function assignFields(desk: Desk, rabbiId: string, backupRabbiId: string | null, now: Date, tried: string[], viaParent = false) {
  return {
    status: 'assigned', deskId: desk.id, desks: FieldValue.arrayUnion(desk.id),
    assignedRabbiId: rabbiId, backupRabbiId, claimedAt: null, waitUntil: null,
    assignedAt: Timestamp.fromDate(now), dueAt: Timestamp.fromMillis(now.getTime() + desk.settings.targetMinutes * 60_000),
    tried, reminded: false, viaParent,
  };
}

/**
 * Where a question goes now. In order: a rabbi on shift who rules by the
 * asker's tradition — at the asker's city, then at קהילה; then anyone on
 * shift for the topic — city, then קהילה. Nobody on shift: a wait for the
 * first shift, at either desk, that can take it. No shift ever: a desk's
 * rabbi at the end of its chain. `exclude` are "desk/rabbi" keys.
 */
async function route(ctx: Ctx, homeCityId: string, topicId: string, shitaId: string, now: Date, exclude: string[] = []): Promise<Routed> {
  const city = await ctx.desk(homeCityId);
  const desks = [city, ctx.nat.kehila].filter((d): d is Desk => !!d);
  const quiet = isShabbatOrYomTov(now);
  const avail = (d: Desk) => new Set([...d.linked].filter((r) => !exclude.includes(key(d.id, r))));

  if (!quiet) {
    const onDuty = desks.map((d) => ({ d, c: onDutyNow(d.settings, topicId, now, avail(d)) }));
    // By tradition, anyone on shift who can take the topic counts — a rabbi
    // who takes every topic and knows the shita beats a topic's own rabbi who
    // does not; among those who know it, the topic's own rabbis first.
    const byShita = shitaId && shitaId !== 'any'
      ? desks.map((d) => {
        const knows = onDutyNow(d.settings, topicId, now, avail(d), true)
          .filter((x) => knowsShita(d.settings, x.rabbiId, shitaId));
        const own = knows.filter((x) => x.match === 'topic');
        return { d, c: own.length ? own : knows };
      })
      : [];
    const tiers = [...byShita, ...onDuty];
    for (const { d, c } of tiers) {
      if (!c.length) continue;
      const [counts, state] = await Promise.all([openCounts(d.id), stateRef(d.id).get()]);
      const chosen = pickRabbi(c, counts, state.data()?.lastAssigned ?? {})!;
      return {
        desk: d, notify: chosen.rabbiId,
        fields: assignFields(d, chosen.rabbiId, chosen.backupRabbiId ?? null, now, [...exclude, key(d.id, chosen.rabbiId)]),
      };
    }
  }

  let best: { d: Desk; at: Date } | null = null;
  for (const d of desks) {
    const linked = avail(d);
    const at = d.settings.schedule.length
      ? nextShiftStart(d.settings, topicId, now, linked, isShabbatOrYomTov)
      : (linked.size ? quietEnd(now) : null);
    if (at && (!best || at.getTime() < best.at.getTime())) best = { d, at };
  }
  if (best) {
    return {
      desk: best.d, notify: null,
      fields: {
        status: 'waiting', deskId: best.d.id, desks: FieldValue.arrayUnion(best.d.id),
        assignedRabbiId: null, backupRabbiId: null, claimedAt: null, viaParent: false,
        waitUntil: Timestamp.fromDate(best.at),
        dueAt: Timestamp.fromMillis(best.at.getTime() + best.d.settings.targetMinutes * 60_000),
      },
    };
  }

  // No shift ever takes this topic: a desk's rabbi at the end of its chain.
  if (!quiet) {
    for (const d of desks) {
      const f = d.settings.fallbackRabbiId;
      if (f && avail(d).has(f)) {
        return { desk: d, notify: f, fields: assignFields(d, f, null, now, [...exclude, key(d.id, f)]) };
      }
    }
  }
  const d = desks[0] ?? null;
  return {
    desk: d, notify: null,
    fields: {
      status: 'waiting', deskId: d?.id ?? KEHILA, desks: FieldValue.arrayUnion(d?.id ?? KEHILA),
      assignedRabbiId: null, backupRabbiId: null, claimedAt: null, waitUntil: null, dueAt: null, viaParent: false,
    },
  };
}

async function notifyRabbi(push: Push, ctx: Ctx, desk: Desk, rabbiId: string, questionId: string, topicId: string, shitaId?: string, reminder = false) {
  const uids = desk.uids.get(rabbiId) ?? [];
  if (!uids.length) return;
  await stateRef(desk.id).set({ lastAssigned: { [rabbiId]: Date.now() } }, { merge: true });
  const title = reminder ? 'תזכורת: שאלה ממתינה לתשובה' : 'שאלה חדשה בהלכה';
  const topic = ctx.topic(topicId);
  const shita = ctx.shita(shitaId);
  const body = topic?.sensitive
    ? 'שאלה ממתינה לך באפליקציה'
    : `נושא: ${topic?.name ?? 'אחר'}${shita ? ` · שיטה: ${shita.name}` : ''}`;
  await push(uids, title, body, openData(questionId)).catch((e) => logger.warn('shut push failed', e));
}

/** "יצחק כ. מנתיבות", "י.כ. מנתיבות", or '' (shown as an anonymous asker). */
export function askerLabel(displayName: string, cityName: string, display: Display): string {
  if (display === 'anon') return '';
  const parts = (displayName ?? '').trim().split(/\s+/).filter((p) => p && !p.includes('@'));
  if (!parts.length) return '';
  const who = display === 'name'
    ? (parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0])
    : `${parts.map((p) => p[0]).join('.')}.`;
  return cityName ? `${who} מ${cityName}` : who;
}

/** The less revealing of two choices: the rabbi may hide more than the asker did, never less. */
const leastOf = (a: Display, b: Display): Display => DISPLAYS[Math.min(DISPLAYS.indexOf(a), DISPLAYS.indexOf(b))];
const asDisplay = (v: unknown): Display | null => (DISPLAYS.includes(v as Display) ? v as Display : null);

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

/** The rabbis this account answers as: one at its city's desk, one at קהילה's. */
function identities(me: Record<string, any>, roles: string[]): { desk: string; rabbiId: string }[] {
  const out: { desk: string; rabbiId: string }[] = [];
  const cityRabbi = (me.halachaRabbiIds ?? [])[0];
  if (roles.includes('halacha_rabbi') && me.homeCityId && cityRabbi) out.push({ desk: me.homeCityId, rabbiId: cityRabbi });
  if (typeof me.kehilaRabbiId === 'string' && me.kehilaRabbiId) out.push({ desk: KEHILA, rabbiId: me.kehilaRabbiId });
  return out;
}

export function shutFunctions(push: Push) {
  const askHalachaQuestion = onCall({ region: REGION }, async (request) => {
    const { uid, me, isAnonymous } = await caller(request);
    if (isAnonymous) throw new HttpsError('permission-denied', 'כדי לשאול צריך להתחבר עם חשבון.');
    const d = (request.data ?? {}) as Record<string, unknown>;
    const body = text(d.text);
    if (body.length < 5) throw new HttpsError('invalid-argument', 'השאלה קצרה מדי.');
    const ctx = await Ctx.load();
    // The asker's own city first: where they live, not the city they browse.
    const cityId: string = me.homeCityId || me.cityId || text(d.cityId, 128) || '';
    const cityDesk = await ctx.desk(cityId);
    if (!cityDesk && !ctx.nat.kehila) throw new HttpsError('failed-precondition', 'מדור השו"ת עדיין אינו פעיל.');

    // A follow-up on a published answer: its topic and tradition, unless the asker chose others.
    const parentShutId = text(d.parentShutId, 128);
    const parent = parentShutId ? (await published().doc(parentShutId).get()).data() : undefined;
    if (parentShutId && !parent) throw new HttpsError('not-found', 'התשובה המקורית לא נמצאה.');

    const topicId = text(d.topicId, 64) || (parent?.topicIds?.[0] as string | undefined) || 'other';
    if (topicId !== 'other' && !ctx.topic(topicId)) throw new HttpsError('invalid-argument', 'יש לבחור נושא.');
    const rawShita = text(d.shitaId, 64) || MINHAG_TO_SHITA[d.minhag as string] || (parent?.shitaId as string | undefined) || 'any';
    const shitaId = rawShita === 'any' || ctx.shita(rawShita) ? rawShita : 'any';
    const askerDisplay = asDisplay(d.askerDisplay) ?? (ctx.topic(topicId)?.sensitive ? 'anon' : 'name');

    const recent = await questions().where('askerUid', '==', uid).get();
    const dayAgo = Date.now() - 24 * 3600_000;
    if (recent.docs.filter((q) => ((q.data().createdAt as Timestamp | undefined)?.toMillis() ?? 0) > dayAgo).length >= DAILY_LIMIT) {
      throw new HttpsError('resource-exhausted', 'אפשר לשלוח עד 5 שאלות ביום.');
    }

    const now = new Date();
    const ref = questions().doc();
    let r: Routed | null = null;
    // Straight to the rabbi who wrote the answer, whatever his shifts.
    if (parent?.deskId && parent?.rabbiId && !isShabbatOrYomTov(now)) {
      const desk = await ctx.desk(parent.deskId);
      if (desk?.linked.has(parent.rabbiId)) {
        r = { desk, notify: parent.rabbiId, fields: assignFields(desk, parent.rabbiId, null, now, [key(desk.id, parent.rabbiId)], true) };
      }
    }
    r ??= await route(ctx, cityId, topicId, shitaId, now);
    await ref.set({
      cityId, askerUid: uid, topicId, shitaId, askerDisplay,
      publishConsent: d.publishConsent !== false,
      parentShutId: parent ? parentShutId : null,
      messages: [{ from: 'asker', text: body, at: Timestamp.fromDate(now) }],
      askerUnread: false, escalations: [],
      createdAt: Timestamp.fromDate(now), lastActivityAt: Timestamp.fromDate(now),
      ...r.fields,
    });
    if (r.notify && r.desk) await notifyRabbi(push, ctx, r.desk, r.notify, ref.id, topicId, shitaId);
    const due = r.fields.dueAt as Timestamp | null;
    return { id: ref.id, status: r.fields.status, deskId: r.fields.deskId, dueAt: due ? due.toMillis() : null };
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
    const desks = q.desks ?? [q.deskId];
    const now = new Date();
    const at = Timestamp.fromDate(now);
    const ctx = await Ctx.load();

    // ── The asker ──
    if (q.askerUid === uid && ['followUp', 'markRead', 'setConsent', 'setDisplay'].includes(action)) {
      if (action === 'markRead') { await ref.update({ askerUnread: false }); return { ok: true }; }
      if (action === 'setConsent') {
        const consent = d.publishConsent === true;
        // Taking consent back takes the question out of the archive at once.
        if (!consent && q.publishedShutId) await published().doc(q.publishedShutId).delete().catch(() => undefined);
        await ref.update({ publishConsent: consent, ...(consent ? {} : { publishedShutId: null }) });
        return { ok: true };
      }
      if (action === 'setDisplay') {
        const display = asDisplay(d.askerDisplay);
        if (!display) throw new HttpsError('invalid-argument', 'בחירה לא מוכרת.');
        await ref.update({ askerDisplay: display });
        if (q.publishedShutId) {
          const entry = published().doc(q.publishedShutId);
          const e = (await entry.get()).data();
          if (e) {
            const shown = leastOf(display, asDisplay(e.rabbiDisplay) ?? 'name');
            await entry.update({ askerDisplay: shown, askerLabel: askerLabel(me.displayName ?? '', await ctx.cityName(q.cityId), shown) });
          }
        }
        return { ok: true };
      }
      const body = text(d.text);
      if (body.length < 2) throw new HttpsError('invalid-argument', 'ההודעה ריקה.');
      if (q.messages.length >= MAX_MESSAGES) throw new HttpsError('resource-exhausted', 'השרשור ארוך מדי. אפשר לשלוח שאלה חדשה.');
      const update: Record<string, unknown> = {
        messages: FieldValue.arrayUnion({ from: 'asker', text: body, at }), lastActivityAt: at,
      };
      let r: Routed | null = null;
      // A follow-up to an answer goes back to the rabbi who answered.
      if (q.status === 'answered') {
        const desk = await ctx.desk(q.answeredDeskId ?? q.deskId);
        const back = q.answeredByRabbiId;
        r = desk && back && desk.linked.has(back)
          ? { desk, notify: back, fields: assignFields(desk, back, null, now, [key(desk.id, back)]) }
          : await route(ctx, q.cityId, q.topicId, q.shitaId ?? 'any', now);
        Object.assign(update, r.fields);
      }
      await ref.update(update);
      if (r?.notify && r.desk) await notifyRabbi(push, ctx, r.desk, r.notify, id, q.topicId, q.shitaId);
      return { ok: true };
    }

    // ── A rabbi, or a city's rabbis_manager ──
    const mine = identities(me, roles);
    const me_ = mine.find((i) => i.desk === q.deskId) ?? mine.find((i) => desks.includes(i.desk));
    const isManager = roles.includes('rabbis_manager') && !!me.homeCityId && desks.includes(me.homeCityId);
    if (!me_ && !isManager) throw new HttpsError('permission-denied', 'אין הרשאה.');
    const myDesk = me_ ? await ctx.desk(me_.desk) : null;
    const myRabbiId = me_?.rabbiId;

    switch (action) {
      case 'claim': {
        if (!myRabbiId || !myDesk || q.status === 'answered') throw new HttpsError('failed-precondition', 'אי אפשר לקחת שאלה זו.');
        await ref.update({
          status: 'assigned', deskId: myDesk.id, desks: FieldValue.arrayUnion(myDesk.id),
          assignedRabbiId: myRabbiId, claimedAt: at, waitUntil: null,
          escalations: FieldValue.arrayUnion({ rabbiId: myRabbiId, deskId: myDesk.id, at, reason: 'claim' }),
        });
        return { ok: true };
      }
      case 'answer': {
        if (!myRabbiId || !myDesk) throw new HttpsError('permission-denied', 'החשבון אינו מקושר לרב ברשימה.');
        const body = text(d.text);
        if (body.length < 2) throw new HttpsError('invalid-argument', 'התשובה ריקה.');
        await ref.update({
          messages: FieldValue.arrayUnion({
            from: 'rabbi', text: body, at, rabbiId: myRabbiId, deskId: myDesk.id, rabbiName: myDesk.names.get(myRabbiId) ?? '',
          }),
          status: 'answered', deskId: myDesk.id, desks: FieldValue.arrayUnion(myDesk.id),
          assignedRabbiId: myRabbiId, answeredByRabbiId: myRabbiId, answeredDeskId: myDesk.id, answeredAt: at,
          dueAt: null, waitUntil: null, claimedAt: null, askerUnread: true, lastActivityAt: at,
        });
        const asker = await push([q.askerUid], 'התקבלה תשובה לשאלתך', 'הקש כדי לקרוא את התשובה', openData(id))
          .catch((e) => { logger.warn('shut asker push failed', e); return 0; });
        return { ok: true, notified: asker > 0 };
      }
      case 'transfer': {
        // To a rabbi of this desk, or of קהילה's.
        const toDesk = await ctx.desk(text(d.deskId, 128) || myDesk?.id || q.deskId);
        const to = text(d.rabbiId, 64);
        if (!toDesk || !(toDesk.id === KEHILA || desks.includes(toDesk.id) || toDesk.id === myDesk?.id)) {
          throw new HttpsError('invalid-argument', 'אי אפשר להעביר לשם.');
        }
        if (!toDesk.linked.has(to)) throw new HttpsError('invalid-argument', 'לרב הזה אין חשבון מקושר.');
        if (q.status === 'answered') throw new HttpsError('failed-precondition', 'השאלה כבר נענתה.');
        await ref.update({
          ...assignFields(toDesk, to, null, now, [...(q.tried ?? []), key(toDesk.id, to)]),
          escalations: FieldValue.arrayUnion({ rabbiId: to, deskId: toDesk.id, at, reason: 'transfer' }),
        });
        await notifyRabbi(push, ctx, toDesk, to, id, q.topicId, q.shitaId);
        return { ok: true };
      }
      case 'setTopic': {
        const topicId = text(d.topicId, 64);
        if (topicId !== 'other' && !ctx.topic(topicId)) throw new HttpsError('invalid-argument', 'נושא לא מוכר.');
        if (q.status === 'answered') { await ref.update({ topicId }); return { ok: true }; }
        // A new topic is routed afresh, away from whoever has it now.
        const exclude = q.assignedRabbiId ? [key(q.deskId, q.assignedRabbiId)] : [];
        let r = await route(ctx, q.cityId, topicId, q.shitaId ?? 'any', now, exclude);
        if (!r.notify && r.fields.status === 'waiting' && !r.fields.waitUntil) r = await route(ctx, q.cityId, topicId, q.shitaId ?? 'any', now);
        await ref.update({ topicId, ...r.fields });
        if (r.notify && r.desk) await notifyRabbi(push, ctx, r.desk, r.notify, id, topicId, q.shitaId);
        return { ok: true };
      }
      case 'publish': {
        // The rabbi publishes a version he worded himself: never the asker's
        // text as sent, and only with the asker's consent.
        if (!myRabbiId || !myDesk) throw new HttpsError('permission-denied', 'החשבון אינו מקושר לרב ברשימה.');
        if (q.status !== 'answered') throw new HttpsError('failed-precondition', 'אפשר לפרסם רק שאלה שנענתה.');
        if (!q.publishConsent) throw new HttpsError('failed-precondition', 'השואל לא הסכים לפרסום.');
        const question = text(d.question, 4000);
        const answer = text(d.answer, 8000);
        if (question.length < 5 || answer.length < 2) throw new HttpsError('invalid-argument', 'חסר נוסח לשאלה או לתשובה.');
        const topicIds = (Array.isArray(d.topicIds) ? d.topicIds : [q.topicId])
          .filter((t): t is string => typeof t === 'string' && !!ctx.topic(t)).slice(0, 5);
        const tags = (Array.isArray(d.tags) ? d.tags : [])
          .map((t) => text(t, 40)).filter(Boolean).slice(0, 12);
        const answeredDesk = (await ctx.desk(q.answeredDeskId ?? q.deskId)) ?? myDesk;
        const answeredBy = q.answeredByRabbiId ?? myRabbiId;
        // The asker's choice, made less revealing if the rabbi sees a reason.
        const rabbiDisplay = asDisplay(d.askerDisplay) ?? 'name';
        const shown = leastOf(q.askerDisplay ?? 'anon', rabbiDisplay);
        const askerDoc = (await db().collection('users').doc(q.askerUid).get()).data();
        const cityName = await ctx.cityName(q.cityId);
        const shita = ctx.shita(q.shitaId);
        const parentId = q.parentShutId && (await published().doc(q.parentShutId).get()).exists ? q.parentShutId : null;
        const entryRef = q.publishedShutId ? published().doc(q.publishedShutId) : published().doc();
        const existing = q.publishedShutId ? await entryRef.get() : null;
        await entryRef.set({
          question, answer, topicIds,
          topicNames: topicIds.map((t) => ctx.topic(t)?.name ?? ''),
          tags,
          cityId: q.cityId, cityName,
          askerDisplay: shown, rabbiDisplay,
          askerLabel: askerLabel(askerDoc?.displayName ?? '', cityName, shown),
          shitaId: q.shitaId && q.shitaId !== 'any' ? q.shitaId : null,
          shitaName: shita?.name ?? null,
          deskId: answeredDesk.id, deskLabel: answeredDesk.label,
          rabbiId: answeredBy, rabbiName: answeredDesk.names.get(answeredBy) ?? '',
          parentId,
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
   * and move overdue ones on — down their desk's chain while it has a shift
   * running, then to whoever routing finds (the asker's city or קהילה).
   * Nothing moves on Shabbat or Yom Tov.
   */
  const shutTick = onSchedule({ schedule: 'every 5 minutes', region: REGION, timeZone: 'Asia/Jerusalem' }, async () => {
    const now = new Date();
    if (isShabbatOrYomTov(now)) return;
    const [waiting, assigned] = await Promise.all([
      questions().where('status', '==', 'waiting').get(),
      questions().where('status', '==', 'assigned').get(),
    ]);
    const ctx = await Ctx.load();

    for (const doc of waiting.docs) {
      const q = doc.data() as QuestionDoc;
      if (q.waitUntil && q.waitUntil.toMillis() > now.getTime()) continue;
      const r = await route(ctx, q.cityId, q.topicId, q.shitaId ?? 'any', now, q.tried ?? []);
      if (!r.notify && !r.fields.waitUntil && !q.waitUntil) continue; // still nowhere to go
      await doc.ref.update(r.fields);
      if (r.notify && r.desk) await notifyRabbi(push, ctx, r.desk, r.notify, doc.id, q.topicId, q.shitaId);
    }

    for (const doc of assigned.docs) {
      const q = doc.data() as QuestionDoc;
      if (q.claimedAt || !q.dueAt || q.dueAt.toMillis() > now.getTime()) continue;
      const desk = await ctx.desk(q.deskId);
      const tried = q.tried ?? (q.assignedRabbiId ? [key(q.deskId, q.assignedRabbiId)] : []);
      let r: Routed | null = null;

      // Down this desk's own chain, while it has a shift running. A follow-up
      // given to the parent answer's rabbi skips it: it goes to the asker's
      // city and קהילה, like any new question.
      if (desk && !q.viaParent && anyShiftNow(desk.settings, now)) {
        const here = tried.filter((k) => k.startsWith(`${desk.id}/`)).map((k) => k.slice(desk.id.length + 1));
        const next = nextInChain(desk.settings, q.topicId, now, desk.linked, here, q.backupRabbiId ?? undefined);
        if (next) r = { desk, notify: next, fields: assignFields(desk, next, null, now, [...tried, key(desk.id, next)]) };
      }
      // Then whoever is on shift elsewhere — the asker's city or קהילה.
      if (!r) {
        const fresh = await route(ctx, q.cityId, q.topicId, q.shitaId ?? 'any', now, tried);
        if (fresh.notify) r = fresh;
        else if (fresh.fields.waitUntil) continue; // someone comes on shift later: try again then
      }

      if (r && r.desk && r.notify) {
        await doc.ref.update({
          ...r.fields,
          escalations: FieldValue.arrayUnion({ rabbiId: r.notify, deskId: r.desk.id, at: Timestamp.fromDate(now), reason: 'overdue' }),
        });
        await notifyRabbi(push, ctx, r.desk, r.notify, doc.id, q.topicId, q.shitaId);
      } else if (!q.reminded && q.assignedRabbiId && desk) {
        // Nobody left anywhere: one reminder to whoever holds it, then quiet.
        await doc.ref.update({ reminded: true, dueAt: null });
        await notifyRabbi(push, ctx, desk, q.assignedRabbiId, doc.id, q.topicId, q.shitaId, true);
      }
    }
  });

  return { askHalachaQuestion, halachaQuestionAction, shutTick };
}
