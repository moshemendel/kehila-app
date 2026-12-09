import type { Lang } from './index';
import { transliterate } from './translit';
import { translateShiurTitle, translateShiurNote } from './shiurText';
import { shiurTopic, shiurAudience } from '../utils/shiurim';

/**
 * Shows a document in the language in use: the text managers typed in Hebrew
 * (names, titles, descriptions) has translations stored on the document by the
 * translateContent Cloud Function:
 *
 *   translations: { en: { name: "Or HaLevana" }, fr: {...}, es: {...} }
 *
 * Each translated field replaces the Hebrew one; a field with no translation
 * keeps its Hebrew. The untouched document stays reachable as `rawOf(doc)`
 * (not enumerable, so spreading or saving the document never carries it):
 * edit screens must start from that, or a manager working in English would
 * save the English text over the Hebrew.
 */
const RAW = '__raw';

const NAME_FIELDS = ['name', 'neighborhood', 'rabbiName', 'rabbi', 'gabbaiName', 'businessName', 'contactName', 'contactPerson'];
const HEB = /[א-ת]/;

/**
 * Names (of synagogues, streets, people) written in Latin letters where nobody
 * has translated them: the fields in NAME_FIELDS, the address and the people
 * listed on the document. Returns the same object when nothing changed.
 */
function withLatinNames<T extends object>(doc: T, lang: Lang): T {
  const src = doc as Record<string, unknown>;
  const phrases = (src.translations as { phrases?: Record<string, Record<string, string>> } | undefined)?.phrases;
  const said = (v: string) => { const t = phrases?.[v.trim()]?.[lang]; return typeof t === 'string' && t.trim() ? t : undefined; };
  const out: Record<string, unknown> = { ...src };
  let changed = false;
  // A stored translation wins. Text in Hebrew falls back to the app's own
  // wording or a transliteration (never in Hebrew itself); text in another
  // language, written by a manager abroad, stays as written when nothing is stored.
  const he = lang === 'he';
  const mk = (fallback: (v: string) => string) => (v: unknown) =>
    typeof v !== 'string' ? v : HEB.test(v) ? (he ? v : (said(v) ?? fallback(v))) : (said(v) ?? v);
  const tl = mk((v) => transliterate(v, lang));
  /** A phrase with a stored translation only — free text is never transliterated. */
  const title = mk((v) => translateShiurTitle(v, lang) ?? v);
  const note = mk((v) => translateShiurNote(v, lang) ?? v);
  const tp = mk((v) => v);
  for (const f of NAME_FIELDS) {
    const v = tl(src[f]);
    if (v !== src[f]) { out[f] = v; changed = true; }
  }
  const addr = src.address;
  if (typeof addr === 'string') {
    const v = tl(addr);
    if (v !== addr) { out.address = v; changed = true; }
  } else if (!he && addr && typeof addr === 'object' && typeof (addr as { he?: string }).he === 'string') {
    const he = (addr as { he: string }).he;
    if (HEB.test(he)) { out.address = { ...(addr as object), he: tl(he) }; changed = true; }
  }
  const mapList = (list: unknown, keys: readonly string[], fn: (v: unknown) => unknown) => {
    if (!Array.isArray(list)) return list;
    let any = false;
    const mapped = list.map((x) => {
      if (!x || typeof x !== 'object') return x;
      const o = x as Record<string, unknown>;
      let item: Record<string, unknown> | null = null;
      for (const k of keys) {
        const v = fn(o[k]);
        if (v !== o[k]) { item = item ?? { ...o }; item[k] = v; }
      }
      if (item) any = true;
      return item ?? x;
    });
    return any ? mapped : list;
  };
  const LISTS: [string, readonly string[], (v: unknown) => unknown][] = [
    ['gabbaim', ['name'], tl],
    ['shiurim', ['rabbi'], tl], ['shiurim', ['title'], title], ['shiurim', ['description'], note],
    ['studyFrameworks', ['rabbi'], tl], ['studyFrameworks', ['title'], title], ['studyFrameworks', ['notes'], note],
    ['synagogueEvents', ['title', 'description', 'location'], tp],
  ];
  // Topic and audience are inferred from the Hebrew wording of a shiur, so fix
  // them from the original before its text is translated.
  if (!he && Array.isArray(src.shiurim) && src.shiurim.length) {
    out.shiurim = (src.shiurim as Record<string, unknown>[]).map((x) =>
      x && typeof x === 'object' ? { ...x, topic: shiurTopic(x as never), audience: shiurAudience(x as never) } : x);
    changed = true;
  }
  for (const [f, keys, fn] of LISTS) {
    const cur = out[f] ?? src[f];
    const v = mapList(cur, keys, fn);
    if (v !== cur) { out[f] = v; changed = true; }
  }
  if (!changed) return doc;
  Object.defineProperty(out, RAW, { value: doc, enumerable: false });
  return out as T;
}

export function localizeDoc<T extends object>(doc: T, lang: Lang): T {
  // Hebrew is what managers write, so only text written in another language has
  // a Hebrew version stored (translations.he): nothing to do without one.
  if (lang === 'he' && !(doc as { translations?: object }).translations) return doc;
  const stored = (doc as { translations?: Record<string, Record<string, unknown>> }).translations?.[lang];
  const base = withLatinNames(doc, lang);
  if (!stored || typeof stored !== 'object') return base;
  const out = { ...base } as Record<string, unknown>;
  let changed = false;
  for (const [k, v] of Object.entries(stored)) {
    if (typeof v === 'string' && v.trim()) { out[k] = v; changed = true; }
  }
  if (!changed) return base;
  Object.defineProperty(out, RAW, { value: rawOf(doc), enumerable: false });
  return out as T;
}

export function localizeList<T extends object>(docs: T[], lang: Lang): T[] {
  return docs.map((d) => localizeDoc(d, lang));
}

/** The document as stored, in Hebrew — for anything that edits and saves it. */
export function rawOf<T extends object>(doc: T): T {
  return ((doc as Record<string, unknown>)[RAW] as T | undefined) ?? doc;
}
