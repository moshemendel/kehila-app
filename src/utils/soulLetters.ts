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
import KADDISH from '../data/kaddishDeRabbanan.json';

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
/** Mikvaot 7 — learned for the letters of נשמה. */
export const MIKVAOT_7: MishnahPart = part('mikvaot7');
/** Kelim 24, learned after it. */
export const KELIM_24: MishnahPart = part('kelim24');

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
 * takes over from what is built in. Only texts with a source are built in.
 */
export type StudyNusach = 'ashkenaz' | 'sefard' | 'edot';

export const STUDY_NUSACH_LABELS: [StudyNusach, string][] = [
  ['ashkenaz', 'אשכנז'], ['sefard', 'ספרד'], ['edot', 'עדות המזרח'],
];

export type Liturgy = Record<string, Partial<Record<StudyNusach, string[]>>>;

/** Built in: Kaddish d'Rabbanan, Ashkenaz (Daat Siddur Ashkenaz, via Sefaria,
 *  one paragraph per line, responses in brackets), and the cemetery blessing. */
/** The blessing on seeing a cemetery, as the religious council gave it — one
 *  text, offered under every nusach until a community's own differs. */
const CEMETERY_BLESSING = [
  "ברוך אתה ה', אלוקינו מלך העולם, אשר יצר אתכם בדין, וזן אתכם בדין, וכלכל אתכם בדין, והחיה אתכם בדין, ואסף אתכם בדין, ויודע מספר כולכם, ועתיד להחיותכם ולהקימכם בדין לחיי העולם הבא, ברוך אתה ה', מחיה המתים",
];

const BUILT_IN: Liturgy = {
  kaddish: { ashkenaz: KADDISH as string[] },
  cemeteryBlessing: { ashkenaz: CEMETERY_BLESSING, sefard: CEMETERY_BLESSING, edot: CEMETERY_BLESSING },
};

/** The paragraphs of a prayer for a nusach — the council's text if it gave one,
 *  else the built-in — or null when there is none for that nusach. */
export function liturgyFor(key: string, nusach: StudyNusach, council?: Liturgy | null): string[] | null {
  const lines = council?.[key]?.[nusach] ?? BUILT_IN[key]?.[nusach];
  return lines && lines.length ? lines : null;
}
