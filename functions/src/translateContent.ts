/**
 * Automatic translation of the Hebrew text managers type in the console.
 *
 * Synagogue and business names, event titles and the like are data, not app
 * strings, so they cannot live in the locale files. When one of these
 * documents is written, this fills `translations` on it:
 *
 *   translations: {
 *     en: { name: "Or HaLevana", ... },
 *     fr: { ... },
 *     es: { ... },
 *     _src: { name: "<hash of the Hebrew it was made from>", ... },
 *   }
 *
 * The app overlays `translations[<language>]` onto the document (see
 * src/i18n/localize.ts) and falls back to the Hebrew where a field is missing.
 *
 * A manager can correct any translation by hand in the console. A field is
 * only translated again when its Hebrew text changed since `_src` was taken,
 * so a hand-made correction survives until the Hebrew itself is edited.
 *
 * Needs the secret ANTHROPIC_API_KEY:
 *   firebase functions:secrets:set ANTHROPIC_API_KEY
 */
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions';
import { createHash } from 'crypto';
import { reviewedName } from './synagogueNames';
import { translateShiurTitle, translateShiurNote } from './shiurText';

const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
const FIRESTORE_REGION = 'me-west1';
const MODEL = 'claude-haiku-5-5';
/** Every language the app shows. */
const ALL = ['he', 'en', 'fr', 'es'] as const;
type Lang = (typeof ALL)[number];
/** The languages a Hebrew text is translated into. */
const FROM_HE = ['en', 'fr', 'es'] as const;

const HEB = /[א-ת]/;
const HAS_LETTERS = /\p{L}/u;

/**
 * The languages a text has to exist in. Text with Hebrew letters is Hebrew,
 * the original, so it is translated into the other three. Anything else
 * (English, French, Spanish: the model tells them apart) is stored in all four
 * languages, its own included, so that nothing is left to work out later.
 */
const targetsOf = (text: string): readonly Lang[] => (HEB.test(text) ? FROM_HE : ALL);

/** The top-level text fields of each collection that are worth translating. */
const FIELDS: Record<string, string[]> = {
  synagogues: ['name', 'neighborhood', 'rabbi', 'rabbiName', 'gabbaiName', 'notes', 'navigationNote'],
  businesses: ['name', 'description', 'neighborhood', 'address'],
  events: ['title', 'description', 'location', 'organizer'],
  kashrutUpdates: ['businessName', 'note'],
  mikvaot: ['name', 'neighborhood', 'address', 'notes', 'description'],
  gemachs: ['name', 'description', 'neighborhood', 'contactName', 'hours'],
  cemeteries: ['name', 'neighborhood', 'address', 'contactName', 'notes'],
  halls: ['name', 'neighborhood', 'address', 'contactName', 'notes'],
};

/**
 * Text inside lists and maps on a document (gabbaim, shiurim, ...) has no field
 * of its own, so it is translated by its Hebrew wording and stored once per
 * phrase: translations.phrases["<Hebrew>"] = { en, fr, es }. The app looks a
 * value up there (src/i18n/localize.ts); the console lets managers correct it.
 * A phrase already in the map is never translated again, so a hand-made
 * correction stays.
 */
const NESTED: Record<string, { list: string; fields: string[] }[]> = {
  synagogues: [
    { list: 'gabbaim', fields: ['name'] },
    { list: 'shiurim', fields: ['title', 'rabbi', 'description'] },
    { list: 'studyFrameworks', fields: ['title', 'rabbi', 'notes'] },
    { list: 'synagogueEvents', fields: ['title', 'description', 'location'] },
  ],
};

function nestedPhrases(collection: string, data: Record<string, unknown>): string[] {
  const out = new Set<string>();
  const add = (v: unknown) => { if (typeof v === 'string' && HAS_LETTERS.test(v) && v.trim()) out.add(v.trim()); };
  if (collection === 'synagogues') add((data.address as { he?: string } | undefined)?.he);
  for (const { list, fields } of NESTED[collection] ?? []) {
    const arr = data[list];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) for (const f of fields) add((item as Record<string, unknown> | null)?.[f]);
  }
  return [...out];
}

/**
 * Shiur titles and notes the app can word itself (shiurText.ts), per Hebrew
 * phrase: those are stored as it words them and never sent to be translated.
 */
function ownPhrases(data: Record<string, unknown>): Map<string, Partial<Record<Lang, string>>> {
  const out = new Map<string, Partial<Record<Lang, string>>>();
  const FIELDS_OF = [
    ['title', translateShiurTitle], ['description', translateShiurNote], ['notes', translateShiurNote],
  ] as const;
  for (const list of ['shiurim', 'studyFrameworks']) {
    const arr = data[list];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      for (const [field, word] of FIELDS_OF) {
        const v = (item as Record<string, unknown> | null)?.[field];
        if (typeof v !== 'string' || !v.trim()) continue;
        const words: Partial<Record<Lang, string>> = {};
        for (const l of FROM_HE) { const t = word(v.trim(), l); if (t) words[l] = t; }
        if (FROM_HE.every((l) => words[l])) out.set(v.trim(), words);
      }
    }
  }
  return out;
}

const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);

type Translations = Partial<Record<Lang, Record<string, string>>> & {
  _src?: Record<string, string>;
  phrases?: Record<string, Partial<Record<Lang, string>>>;
};

async function translate(texts: Record<string, string>, apiKey: string): Promise<Record<Lang, Record<string, string>> | null> {
  const prompt =
    'You translate short texts from the app of a Jewish community (synagogues, kosher businesses, events, shiurim). ' +
    'Each text is written by a community manager in Hebrew (he), English (en), French (fr) or Spanish (es): ' +
    'work out which, and give it in all four languages. For the language a text is already written in, ' +
    'return it unchanged.\n' +
    '- Names of synagogues, people and places: transliterate the way the community would write them in that language ' +
    '(e.g. "אור הלבנה" -> "Or HaLevana", and "Or HaLevana" -> "אור הלבנה" in Hebrew); translate only if the name is an ' +
    'ordinary phrase. A place outside Israel takes its usual Hebrew name (Brooklyn -> ברוקלין).\n' +
    '- Keep halachic and community terms in their usual transliteration (minyan, shiur, mikveh, eruv, Chabad).\n' +
    '- Keep numbers, times and phone numbers unchanged. Do not add or drop information.\n' +
    'Return ONLY JSON of the form {"he":{key:text},"en":{key:text},"fr":{key:text},"es":{key:text}} using exactly the input keys.\n\n' +
    JSON.stringify(texts);

  // Translation needs little reasoning; low effort keeps the cost down.
  const request = () => fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODEL, max_tokens: 8000, output_config: { effort: 'low' },
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  // A bulk change can pass the rate limit: wait as told, then try again.
  let res = await request();
  for (let i = 0; i < 4 && (res.status === 429 || res.status === 529); i++) {
    const wait = Math.min(Number(res.headers.get('retry-after')) || 15 * (i + 1), 60);
    await new Promise((r) => setTimeout(r, wait * 1000));
    res = await request();
  }
  if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = body.content?.find((c) => c.type === 'text')?.text ?? '';
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  const parsed = JSON.parse(json) as Record<Lang, Record<string, string>>;
  return ALL.every((l) => parsed[l] && typeof parsed[l] === 'object') ? parsed : null;
}

function translator(collection: string) {
  const fields = FIELDS[collection];
  return onDocumentWritten(
    { document: `${collection}/{docId}`, region: FIRESTORE_REGION, secrets: [ANTHROPIC_API_KEY], retry: false, timeoutSeconds: 300 },
    async (event) => {
      const after = event.data?.after.exists ? event.data.after.data() : undefined;
      if (!after) return;

      // Some editors replace the whole document, which drops `translations` and
      // any hand-made correction in it: carry the previous ones over.
      const dropped = !after.translations && !!event.data?.before.data()?.translations;
      const current = ((after.translations ?? event.data?.before.data()?.translations) ?? {}) as Translations;
      const src = current._src ?? {};

      // Only the fields whose Hebrew changed (or that were never translated).
      const todo: Record<string, string> = {};
      const nextSrc: Record<string, string> = { ...src };
      for (const f of fields) {
        const v = after[f];
        // Numbers, hours and the like read the same in every language.
        if (typeof v !== 'string' || !HAS_LETTERS.test(v)) { delete nextSrc[f]; continue; }
        const h = hash(v);
        const missing = targetsOf(v).some((l) => !current[l]?.[f]);
        if (src[f] !== h || missing) { todo[f] = v; nextSrc[f] = h; }
      }
      const phrases = { ...(current.phrases ?? {}) };
      const own = collection === 'synagogues' ? ownPhrases(after) : new Map<string, Partial<Record<Lang, string>>>();
      let worded = false;
      const newPhrases = nestedPhrases(collection, after).filter((p) => {
        if (targetsOf(p).every((l) => phrases[p]?.[l])) return false;
        const mine = own.get(p);
        if (!mine) return true;
        phrases[p] = { ...mine, ...(phrases[p] ?? {}) };
        worded = true;
        return false;
      });
      if (!worded && Object.keys(todo).length === 0 && newPhrases.length === 0) {
        if (dropped) await event.data!.after.ref.update({ translations: current });
        return;
      }

      // A synagogue's name (also on its hall) comes from the reviewed list where
      // it is there; only the others are translated automatically.
      const isShul = collection === 'synagogues' || (collection === 'halls' && after.kind === 'synagogue');
      const reviewed = isShul && todo.name ? reviewedName(todo.name) : undefined;
      if (reviewed) delete todo.name;

      const apiKey = ANTHROPIC_API_KEY.value();
      let out: Record<Lang, Record<string, string>> | null = null;
      try {
        if (Object.keys(todo).length) out = await translate(todo, apiKey);
        // Phrases go in batches so a long schedule of shiurim fits one answer.
        for (let i = 0; i < newPhrases.length; i += 40) {
          const batch: Record<string, string> = {};
          newPhrases.slice(i, i + 40).forEach((p, j) => { batch[`p${j}`] = p; });
          const got = await translate(batch, apiKey);
          if (!got) continue;
          newPhrases.slice(i, i + 40).forEach((p, j) => {
            phrases[p] = { ...(phrases[p] ?? {}) };
            for (const l of targetsOf(p)) {
              const t = got[l][`p${j}`];
              if (!phrases[p][l] && typeof t === 'string' && t.trim()) phrases[p][l] = t.trim();
            }
          });
        }
      } catch (e) {
        logger.error('translateContent failed', { collection, id: event.params.docId, error: String(e) });
        if (dropped) await event.data!.after.ref.update({ translations: current });
        return;
      }

      const next: Translations = { ...current, _src: nextSrc, phrases };
      for (const l of ALL) {
        next[l] = { ...(current[l] ?? {}) };
        for (const f of Object.keys(todo)) {
          // A Hebrew original has no Hebrew "translation" of itself (and a field
          // that was English before has to lose the one it had).
          if (!targetsOf(todo[f]).includes(l)) { delete next[l]![f]; continue; }
          const t = out?.[l][f];
          if (typeof t === 'string' && t.trim()) next[l]![f] = t.trim();
        }
        if (reviewed && l !== 'he') next[l]!.name = reviewed[l];
      }
      if (!Object.keys(next.he ?? {}).length) delete next.he;
      // Our own write triggers this function again: stop when nothing changed
      // (a translation that came back empty would otherwise loop).
      if (!dropped && JSON.stringify(next) === JSON.stringify(current)) return;
      await event.data!.after.ref.update({ translations: next });
    },
  );
}

export const translateSynagogues = translator('synagogues');
export const translateBusinesses = translator('businesses');
export const translateEvents = translator('events');
export const translateKashrutUpdates = translator('kashrutUpdates');
export const translateMikvaot = translator('mikvaot');
export const translateGemachs = translator('gemachs');
export const translateCemeteries = translator('cemeteries');
export const translateHalls = translator('halls');
