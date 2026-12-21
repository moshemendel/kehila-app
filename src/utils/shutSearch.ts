/**
 * Search over the שו"ת archive, on the device. Pure, so it can be checked
 * without the app.
 *
 * Hebrew needs three allowances a plain substring search misses:
 *  - niqqud and cantillation are ignored, and final letters match their
 *    ordinary forms (ם/מ, ן/נ, ץ/צ, ף/פ, ך/כ);
 *  - a word may carry prefixes: ו, ה, ב, ל, מ, ש, כ, alone or stacked
 *    ("ובשבת", "שבשבת", "כשהמים") — so "שבת" finds "ובשבת";
 *  - quotation marks and geresh are dropped, so חו"ל, חול and חו״ל meet.
 * A query word also matches the start of a longer word ("נר" finds "נרות").
 */

const MARKS = /[\u0591-\u05C7]/g;
const FINALS: Record<string, string> = { 'ם': 'מ', 'ן': 'נ', 'ץ': 'צ', 'ף': 'פ', 'ך': 'כ' };
const PREFIX = /^[והבלמשכ]{1,3}/;

export function normalize(text: string): string {
  return text
    .replace(MARKS, '')
    .replace(/["'״׳`]/g, '')
    .replace(/[םןץףך]/g, (c) => FINALS[c])
    .toLowerCase();
}

export function tokens(text: string): string[] {
  return normalize(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** The word and its forms without one, two or three leading prefix letters. */
function forms(word: string): string[] {
  const out = [word];
  const m = PREFIX.exec(word);
  if (m) {
    for (let i = 1; i <= m[0].length; i++) {
      const rest = word.slice(i);
      // A bare one- or two-letter stem is too short to be a word on its own.
      if (rest.length >= 2) out.push(rest);
    }
  }
  return out;
}

function wordMatches(docWord: string, q: string): 0 | 1 | 2 {
  let best: 0 | 1 | 2 = 0;
  for (const f of forms(docWord)) {
    if (f === q) return 2;
    if (q.length >= 2 && f.startsWith(q)) best = 1;
  }
  return best;
}

export interface Searchable {
  question: string;
  answer: string;
  topicNames: string[];
  tags: string[];
  rabbiName: string;
}

interface Prepared { q: string[]; a: string[]; meta: string[] }
const cache = new WeakMap<object, Prepared>();
function prepare(e: Searchable): Prepared {
  let p = cache.get(e);
  if (!p) {
    p = { q: tokens(e.question), a: tokens(e.answer), meta: tokens([...e.topicNames, ...e.tags, e.rabbiName].join(' ')) };
    cache.set(e, p);
  }
  return p;
}

/**
 * Score of an entry for a query: 0 = not a match. Every query word must be
 * found somewhere; an exact word counts more than a word start, and a hit in
 * the question, a topic or a tag more than one in the answer.
 */
export function score(e: Searchable, query: string): number {
  const qs = tokens(query);
  if (!qs.length) return 1;
  const p = prepare(e);
  let total = 0;
  for (const word of qs) {
    // The query word as typed, or — when someone types "ובשבת" — without its
    // prefixes, but only down to three letters, to keep "שבת" from becoming "בת".
    // And without a common ending, so "ברכה" meets "ברכות" and "מברכים".
    const stems = forms(word).filter((f, i) => i === 0 || f.length >= 3);
    const variants = stems.flatMap((f) => {
      const m = /^(.{3,}?)(ות|ימ|ה|ת)$/.exec(f);
      return m ? [f, m[1]] : [f];
    });
    const best = (words: string[]) => words.reduce<number>(
      (m, w) => Math.max(m, ...variants.map((q) => wordMatches(w, q))), 0);
    const inMeta = best(p.meta), inQ = best(p.q), inA = best(p.a);
    if (!inMeta && !inQ && !inA) return 0;
    total += inMeta * 3 + inQ * 2 + inA;
  }
  return total;
}

/** The entries that match, best first; ties keep the order given (newest first). */
export function search<T extends Searchable>(entries: T[], query: string): T[] {
  if (!tokens(query).length) return entries;
  return entries
    .map((e, i) => ({ e, i, s: score(e, query) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.e);
}
