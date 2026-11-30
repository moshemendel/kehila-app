/**
 * אותיות נשמה — the custom of learning, for an ascent of the soul, the verses
 * of Psalm 119 that begin with each letter of the deceased's name and then
 * with the letters of "נשמה". Psalm 119 is an acrostic of 22 sections of eight
 * verses, one per letter, so letter number n (א = 1) owns verses 8n-7 … 8n.
 *
 * The verses are in ./data/psalm119.json — the Masoretic text (Miqra according
 * to the Masorah, from Sefaria), vowels kept and cantillation marks removed.
 */
import PSALM_119 from '../data/psalm119.json';
import MISHNAYOT from '../data/mishnayot.json';
import CEMETERY from '../data/psalmsCemetery.json';
import RABBI_CHANANYA from '../data/rabbiChananya.json';
import LITURGY_TEXTS from '../data/liturgy.json';
import {
  KADDISH_ASHKENAZ, KADDISH_SEFARD, KADDISH_EDOT, withoutAlYisrael, LESHEM_YICHUD_EDOT,
  CEMETERY_BLESSING_ASHKENAZ_SEFARD, CEMETERY_BLESSING_EDOT,
} from '../data/mourningPrayers';
import { HASHKAVA_EDOT, TZIDUK_HADIN_EDOT, BIRKAT_HAMAZON_AVELIM_EDOT } from '../data/siddurEdot';

const LETTERS = 'אבגדהוזחטיכלמנסעפצקרשת';

/** Final forms read as their ordinary letter. */
const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

export interface SoulLetter {
  letter: string;
  /** First and last verse of Psalm 119 under this letter. */
  from: number;
  to: number;
}

function letterEntry(ch: string): SoulLetter | null {
  const i = LETTERS.indexOf(FINALS[ch] ?? ch);
  return i < 0 ? null : { letter: LETTERS[i], from: i * 8 + 1, to: i * 8 + 8 };
}

/** Letters of the name in order (spaces, vowels and punctuation dropped),
 *  then נשמה. */
export function soulLetters(name: string): { name: SoulLetter[]; neshama: SoulLetter[] } {
  const own = [...name].map(letterEntry).filter((x): x is SoulLetter => !!x);
  const neshama = [...'נשמה'].map(letterEntry).filter((x): x is SoulLetter => !!x);
  return { name: own, neshama };
}

/** Every letter, in order — what is shown when no name has been entered. */
export const ALEF_BET: SoulLetter[] = [...LETTERS].map((ch) => letterEntry(ch)!);

// ─── Mishnayot ───────────────────────────────────────────────────────────────

/**
 * Each letter has a chapter of Mishnah whose first word begins with it, and
 * the study runs through the chapters of the deceased's letters. The pairing is
 * the customary one (as set out in "סדר הלימוד לעילוי נשמה"); the text is the
 * Mishnah (Torat Emet 357, public domain, via Sefaria), vowels kept.
 * ./data/mishnayot.json holds the 22 chapters, Mikvaot 7 and Kelim 24.
 */
interface MishnahChapter { ref: string; mishnayot: string[] }
const MISHNAH = MISHNAYOT as Record<string, MishnahChapter>;

export interface MishnahPart { ref: string; mishnayot: { n: number; text: string }[] }

function part(key: string): MishnahPart {
  const c = MISHNAH[key];
  return { ref: c.ref, mishnayot: c.mishnayot.map((text, i) => ({ n: i + 1, text })) };
}

/** The Mishnah chapter that goes with a letter. */
export const mishnahOf = (l: SoulLetter): MishnahPart => part(l.letter);
/** The mishnayot first..last of a chapter, keeping their own numbers. */
function excerpt(key: string, first: number, last: number, label: string): MishnahPart {
  const whole = part(key);
  return { ref: `${whole.ref}, ${label}`, mishnayot: whole.mishnayot.filter((m) => m.n >= first && m.n <= last) };
}

/** Mikvaot 7:4–7 — the four mishnayot that open with נ, ש, מ, ה. */
export const NESHAMA_MISHNAYOT: MishnahPart = excerpt('mikvaot7', 4, 7, 'משניות ד׳–ז׳');

/** Kelim 24, learned after them: the Eastern communities say the whole chapter,
 *  Ashkenaz and Sefard its first three mishnayot. */
export const kelimFor = (nusach: StudyNusach): MishnahPart =>
  nusach === 'edot' ? part('kelim24') : excerpt('kelim24', 1, 3, 'משניות א׳–ג׳');

// ─── Psalms said at the cemetery ─────────────────────────────────────────────

export interface PsalmPart { n: number; title: string; verses: { n: number; text: string }[] }

/** The psalms customarily read at a grave: 33, 16, 17, 72, 91, 104, 130. */
export const CEMETERY_PSALMS: PsalmPart[] = (CEMETERY as { n: number; title: string; verses: string[] }[])
  .map((p) => ({ n: p.n, title: p.title, verses: p.verses.map((text, i) => ({ n: i + 1, text })) }));

/** The eight verses under a letter, with their numbers. */
export function versesOf(l: SoulLetter): { n: number; text: string }[] {
  const out: { n: number; text: string }[] = [];
  for (let n = l.from; n <= l.to; n++) out.push({ n, text: (PSALM_119 as string[])[n - 1] });
  return out;
}

// ─── Prayers, by nusach ──────────────────────────────────────────────────────

/**
 * The Kaddish and the prayers differ between Ashkenaz, Sefard and the Eastern
 * communities, so a text belongs to ONE nusach and is never shown to another.
 * A part with no text for the chosen nusach says so, and the religious council
 * can supply its own approved text per nusach (City.mourningLiturgy), which
 * takes over from what is built in. A built-in text the council has not
 * approved is shown marked as such.
 */
export type StudyNusach = 'ashkenaz' | 'sefard' | 'edot';

export const STUDY_NUSACH_LABELS: [StudyNusach, string][] = [
  ['ashkenaz', 'אשכנז'], ['sefard', 'ספרד'], ['edot', 'עדות המזרח'],
];

export type Liturgy = Record<string, Partial<Record<StudyNusach, string[]>>>;

/** The same for everyone — Mishnah Makkot 3:16 (Torat Emet 357, via Sefaria),
 *  said after the Mishnayot and before the Kaddish. */
export const AGGADAH: string[] = RABBI_CHANANYA as string[];

/** Settled: the cemetery blessing, one wording for Ashkenaz and Sefard and one
 *  for the Eastern communities. */
const APPROVED: Liturgy = {
  cemeteryBlessing: {
    ashkenaz: CEMETERY_BLESSING_ASHKENAZ_SEFARD,
    sefard: CEMETERY_BLESSING_ASHKENAZ_SEFARD,
    edot: CEMETERY_BLESSING_EDOT,
  },
};

/** Awaiting the council's approval — the reviewed texts in data/mourningPrayers. */
const REVIEWED: Liturgy = {
  leShemYichud: { edot: LESHEM_YICHUD_EDOT },
  hashkava: { edot: HASHKAVA_EDOT },
  tzidukHaDin: { edot: TZIDUK_HADIN_EDOT },
  birkatAvelim: { edot: BIRKAT_HAMAZON_AVELIM_EDOT },
  kaddish: { ashkenaz: KADDISH_ASHKENAZ, sefard: KADDISH_SEFARD, edot: KADDISH_EDOT },
  kaddishYatom: {
    ashkenaz: withoutAlYisrael(KADDISH_ASHKENAZ),
    sefard: withoutAlYisrael(KADDISH_SEFARD),
    edot: withoutAlYisrael(KADDISH_EDOT),
  },
};

/**
 * El Maleh Rachamim (Ashkenaz and Sefard) comes from Hebrew Wikisource
 * (CC BY-SA, so the screen credits it); ./data/liturgy.json records the page
 * revision. Also unapproved.
 */
const WIKISOURCE = LITURGY_TEXTS.texts as Liturgy;

/** The paragraphs of a prayer for a nusach — the council's text if it gave one,
 *  else the built-in; `draft` when not yet approved, `credit` when the source
 *  must be named — or null when there is none for that nusach. */
export function liturgyFor(
  key: string, nusach: StudyNusach, council?: Liturgy | null,
): { lines: string[]; draft: boolean; credit?: string } | null {
  const given = council?.[key]?.[nusach] ?? APPROVED[key]?.[nusach];
  if (given?.length) return { lines: given, draft: false };
  const reviewed = REVIEWED[key]?.[nusach];
  if (reviewed?.length) return { lines: reviewed, draft: true };
  const sourced = WIKISOURCE[key]?.[nusach];
  return sourced?.length ? { lines: sourced, draft: true, credit: 'ויקיטקסט (CC BY-SA)' } : null;
}
