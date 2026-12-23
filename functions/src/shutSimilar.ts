/**
 * שו"ת, phase D: before a question is sent, look in the archive for answers
 * that already answer it.
 *
 * Word search narrows the archive to a few candidates; Claude Haiku 5.5 reads
 * them beside the new question and keeps only those that answer the same
 * question. Asking must never depend on this: any failure returns no matches,
 * and the app sends the question as usual.
 *
 * Needs the secret ANTHROPIC_API_KEY (shared with translateContent).
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { getFirestore } from 'firebase-admin/firestore';

const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
const MODEL = 'claude-haiku-5-5';
const REGION = 'europe-west1';
/** Checks a user may run in a day: each is one small model call. */
const DAILY_LIMIT = 30;
const CANDIDATES = 15;
const MAX_MATCHES = 3;

export interface SimilarEntry {
  id: string;
  question: string;
  answer: string;
  rabbiName: string;
  deskLabel: string;
  cityName: string;
  topicNames: string[];
  shitaName: string | null;
  parentId: string | null;
}

interface Indexed extends SimilarEntry { topicIds: string[]; words: Map<string, number> }

// ─── Words ────────────────────────────────────────────────────────────────────

const FINALS: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
/** Words that say nothing about what is asked. */
const STOP = new Set([
  'של', 'את', 'על', 'אם', 'האם', 'מה', 'זה', 'זו', 'זאת', 'יש', 'אין', 'לא', 'כן', 'גם', 'או', 'עם', 'כל', 'אני',
  'הוא', 'היא', 'הם', 'הן', 'אנחנו', 'אתה', 'את', 'לי', 'לו', 'לה', 'לנו', 'שלי', 'שלו', 'שלה', 'שלנו', 'אבל', 'כי',
  'אז', 'רק', 'עוד', 'כבר', 'היה', 'הייתה', 'להיות', 'צריך', 'צריכה', 'אפשר', 'מותר', 'אסור', 'איך', 'למה', 'מתי',
  'איפה', 'כמה', 'הרב', 'רב', 'שלום', 'תודה', 'שאלה', 'בבקשה', 'אחד', 'אחת', 'כך', 'כמו', 'יותר', 'פחות', 'מאוד',
  'אותו', 'אותה', 'ממנו', 'בו', 'בה', 'לפני', 'אחרי', 'בין', 'עד', 'אל', 'מן', 'מי', 'ש',
]);

/** "בשבת," → ["בשבת", "שבת"]: the word, and the word without a one-letter prefix. */
export function wordsOf(text: string): string[] {
  const clean = text
    .replace(/[\u0591-\u05C7]/g, '')
    .replace(/[ךםןףץ]/g, (c) => FINALS[c])
    .toLowerCase()
    .replace(/[^\u05D0-\u05EAa-z0-9]+/g, ' ');
  const out: string[] = [];
  for (const w of clean.split(' ')) {
    if (w.length < 2 || STOP.has(w)) continue;
    out.push(w);
    // ו/ה/ב/ל/מ/ש/כ before a word, and two of them (ובשבת, שבשבת).
    let v = w;
    for (let i = 0; i < 2 && v.length >= 4 && 'והבלמשכ'.includes(v[0]); i++) {
      v = v.slice(1);
      if (!STOP.has(v)) out.push(v);
    }
  }
  return out;
}

function weigh(e: { question: string; answer: string; tags?: string[]; topicNames?: string[] }): Map<string, number> {
  const m = new Map<string, number>();
  const add = (text: string, w: number) => {
    for (const x of new Set(wordsOf(text))) m.set(x, Math.max(m.get(x) ?? 0, w));
  };
  add(e.answer, 1);
  add([...(e.tags ?? []), ...(e.topicNames ?? [])].join(' '), 2);
  add(e.question, 3);
  return m;
}

// ─── The archive, kept for a few minutes ──────────────────────────────────────

let cache: { at: number; entries: Indexed[]; df: Map<string, number> } | null = null;

async function archive() {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache;
  const snap = await getFirestore().collection('shut')
    .select('question', 'answer', 'tags', 'topicIds', 'topicNames', 'rabbiName', 'deskLabel', 'cityName', 'shitaName', 'parentId')
    .get();
  const entries: Indexed[] = snap.docs.map((d) => {
    const x = d.data();
    const e = {
      id: d.id,
      question: String(x.question ?? ''), answer: String(x.answer ?? ''),
      rabbiName: String(x.rabbiName ?? ''), deskLabel: String(x.deskLabel ?? ''), cityName: String(x.cityName ?? ''),
      topicIds: Array.isArray(x.topicIds) ? x.topicIds : [], topicNames: Array.isArray(x.topicNames) ? x.topicNames : [],
      shitaName: x.shitaName ?? null, parentId: x.parentId ?? null,
    };
    return { ...e, words: weigh({ ...e, tags: Array.isArray(x.tags) ? x.tags : [] }) };
  });
  const df = new Map<string, number>();
  for (const e of entries) for (const w of e.words.keys()) df.set(w, (df.get(w) ?? 0) + 1);
  cache = { at: Date.now(), entries, df };
  return cache;
}

/** The entries sharing the most telling words with the question, best first. */
export function narrow(text: string, topicId: string, entries: Indexed[], df: Map<string, number>, n = CANDIDATES): Indexed[] {
  const asked = [...new Set(wordsOf(text))];
  const N = Math.max(entries.length, 1);
  const scored = entries.map((e) => {
    let s = 0;
    for (const w of asked) {
      const weight = e.words.get(w);
      // A word few answers use says more than one most of them use.
      if (weight) s += weight * Math.log(1 + N / (df.get(w) ?? 1));
    }
    if (s > 0 && topicId && e.topicIds.includes(topicId)) s *= 1.3;
    return { e, s };
  });
  return scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, n).map((x) => x.e);
}

// ─── The model's choice ───────────────────────────────────────────────────────

async function pick(question: string, candidates: Indexed[], apiKey: string): Promise<string[]> {
  const list = candidates.map((c) => ({
    id: c.id, question: c.question.slice(0, 1200), answer: c.answer.slice(0, 600),
  }));
  const prompt =
    'A user of a Jewish community app is about to send a question in halacha to a rabbi. ' +
    'Below are questions a rabbi has already answered in the app\'s archive. ' +
    'Choose the archived questions whose answer also answers the new question: the same practical question, ' +
    'in circumstances that do not change the ruling. A question on the same topic that asks something else ' +
    'does not count, nor does one whose details differ in a way that could change the answer ' +
    '(e.g. meat vs. dairy, Shabbat vs. a weekday, before vs. after the fact). When unsure, leave it out: ' +
    'the user can always ask. Return at most ' + MAX_MATCHES + ' ids, the best first, or none.\n\n' +
    'New question:\n' + question.slice(0, 2000) + '\n\nArchive:\n' + JSON.stringify(list);

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODEL, max_tokens: 2000,
      output_config: {
        effort: 'low',
        format: {
          type: 'json_schema',
          schema: {
            type: 'object',
            properties: { ids: { type: 'array', items: { type: 'string' } } },
            required: ['ids'], additionalProperties: false,
          },
        },
      },
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = (await res.json()) as { stop_reason?: string; content?: { type: string; text?: string }[] };
  if (body.stop_reason === 'refusal' || body.stop_reason === 'max_tokens') return [];
  const text = body.content?.find((c) => c.type === 'text')?.text ?? '';
  const ids = (JSON.parse(text) as { ids?: unknown }).ids;
  const known = new Set(candidates.map((c) => c.id));
  return Array.isArray(ids) ? [...new Set(ids.filter((x): x is string => typeof x === 'string' && known.has(x)))].slice(0, MAX_MATCHES) : [];
}

/** One more check today for this user, or false past the limit. */
async function allow(uid: string): Promise<boolean> {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const ref = getFirestore().collection('shutState').doc(`similar_${uid}`);
  return getFirestore().runTransaction(async (t) => {
    const d = (await t.get(ref)).data();
    const n = d?.day === day ? Number(d.n ?? 0) : 0;
    if (n >= DAILY_LIMIT) return false;
    t.set(ref, { day, n: n + 1 });
    return true;
  });
}

export const findSimilarShut = onCall({ region: REGION, secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 40 }, async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'יש להתחבר.');
  const d = (request.data ?? {}) as { text?: unknown; topicId?: unknown };
  const text = typeof d.text === 'string' ? d.text.trim().slice(0, 4000) : '';
  const topicId = typeof d.topicId === 'string' ? d.topicId.slice(0, 64) : '';
  if (text.length < 10) return { matches: [] };

  try {
    const { entries, df } = await archive();
    const candidates = narrow(text, topicId, entries, df);
    if (!candidates.length) return { matches: [] };
    if (!(await allow(request.auth.uid))) return { matches: [] };
    const ids = await pick(text, candidates, ANTHROPIC_API_KEY.value());
    const byId = new Map(candidates.map((c) => [c.id, c]));
    const matches: SimilarEntry[] = ids.map((id) => {
      const { words: _w, topicIds: _t, ...e } = byId.get(id)!;
      return { ...e, answer: e.answer.slice(0, 500) };
    });
    logger.info('shut similar', { candidates: candidates.length, matches: matches.length });
    return { matches };
  } catch (e) {
    // Never stand between the asker and the rabbi.
    logger.warn('shut similar failed', e);
    return { matches: [] };
  }
});
