import { SYNAGOGUE_NAMES } from './synagogueNames';
import type { Lang } from './index';

/**
 * Hebrew names written in Latin letters, for the names of synagogues, streets,
 * neighborhoods and people when no translation has been stored on the document
 * (see localize.ts). Hebrew is written without vowels, so a letter-by-letter
 * conversion alone gives poor results; words that occur in the community's data
 * are therefore spelled from a list, and only unknown words are guessed.
 *
 * The list is written once, in the English spelling. French and Spanish are
 * derived from it by the few sounds they write differently:
 *   ch (ח/כ)  en Chaim   fr 'Haïm-style 'h   es Jaim-style j
 *   sh (ש)    en Shalom  fr Chalom (ch)       es Shalom
 *   tz (צ)    en Tzion   fr Tsion (ts)        es Tzion
 *   u         en Gur     fr Gour (ou)         es Gur
 */

const WORDS: Record<string, string> = {
  // places and street words
  מצפה: 'Mitzpe', השדה: 'HaSadeh', צמח: 'Tzemach', נבו: 'Nevo', מרכז: 'Merkaz', העיר: 'HaIr', בית: 'Beit',
  הכנסת: 'HaKnesset', נופי: 'Nofei', סלע: 'Sela', מגדים: 'Magdim', היכל: 'Heichal', דרך: 'Derech', גבעת: 'Givat',
  מדבר: 'Midbar', אור: 'Or', הרכס: 'HaRechess', המייסדים: 'HaMeyasdim', כלי: 'Klei', שיר: 'Shir', האלמוג: 'HaAlmog',
  אוהל: 'Ohel', אהל: 'Ohel', התורה: 'HaTorah', פארק: 'Park', מעלות: 'Maalot', החיים: 'HaChaim', נחלת: 'Nachalat',
  מישור: 'Mishor', פרי: 'Pri', הקנה: 'HaKaneh', ברכת: 'Birkat', הצפצפה: 'HaTzaftzefa', משכן: 'Mishkan',
  הגילגל: 'HaGilgal', אבני: 'Avnei', החושן: 'HaChoshen', מעלה: 'Maale', אדומים: 'Adumim', קדם: 'Kedem',
  העוגב: 'HaUgav', 'חב"ד': 'Chabad', המרכזי: 'HaMerkazi', אהבת: 'Ahavat', הלבונה: 'HaLevana', ציון: 'Tzion',
  כולל: 'Kollel', גיא: 'Gai', אבות: 'Avot', ככר: 'Kikar', סוריט: 'Surit', דלתות: 'Dlatot', המלך: 'HaMelech',
  האשל: 'HaEshel', עמל: 'Amal', תפארת: 'Tiferet', דגניה: 'Degania', כנרת: 'Kinneret', עץ: 'Etz', הצור: 'HaTzur',
  אורן: 'Oren', 'מתנ"ס': 'Matnas', 'ביה"ס': 'Beit HaSefer', קהילה: 'Kehila', אתיופית: 'Ethiopian',
  ישרים: 'Yesharim', הנחלים: 'HaNechalim', נחלים: 'Nechalim', הר: 'Har', חיבת: 'Chibat', המיצדים: 'HaMetzadim',
  המצדים: 'HaMetzadim', הגיתית: 'HaGitit', מגן: 'Magen', נוסח: 'Nusach', אחיד: 'Achid', הקרן: 'HaKeren',
  עשור: 'Asor', נבל: 'Nevel', קניון: 'Canyon', אחדות: 'Achdut', תלמי: 'Talmei', אולמי: 'Ulmei', רחוב: 'Rechov',
  זהב: 'Zahav', התוף: 'HaTof', מוסר: 'Musar', הצילצל: 'HaTziltzal', מחניים: 'Machanayim', החליל: 'HaChalil',
  קהל: 'Kahal', חסידים: 'Chasidim', השופר: 'HaShofar', חסדי: 'Chasdei', קול: 'Kol', התור: 'HaTor', במעלה: 'BaMaale',
  אולפנת: 'Ulpenat', עת: 'Et', הזמיר: 'HaZamir', אהבה: 'Ahava', וחסד: 'VeChesed', הצלף: 'HaTzalaf', הדקל: 'HaDekel',
  אוהבי: 'Ohavei', רווח: 'Revach', זרוע: 'Zeroa', השיזף: 'HaShizaf', העם: 'HaAm', מבוא: 'Mevo', אמרי: 'Imrei',
  פי: 'Pi', הערבה: 'HaArava', משכנותיך: 'Mishkenotecha', חליבה: 'Chaliva', שיח: 'Siach', לעם: 'LaAm', שערי: 'Shaarei',
  שער: 'Shaar', בנים: 'Banim', תימן: 'Teiman', החלמיש: 'HaChalamish', ישיבת: 'Yeshivat', ההסדר: 'HaHesder',
  ישיבה: 'Yeshiva', תיכונית: 'Tichonit', פני: 'Penei', בגן: 'BaGan', בגלגל: 'BaGilgal', השחם: 'HaShacham',
  אפיקים: 'Afikim', אשדות: 'Ashdot', איחוד: 'Ichud', קבוצה: 'Kvutza', מושבה: 'Moshava', הרב: 'HaRav', רב: 'Rav',
  עין: 'Ein', גב: 'Gav', נעים: 'Naim', פוריה: 'Poria', כפר: 'Kfar', עבודה: 'Avoda', מעשה: 'Maase', ידיו: 'Yadav',
  הגולן: 'HaGolan', תל: 'Tel', קציר: 'Katzir', האון: 'HaOn', רבנו: 'Rabbeinu', עוז: 'Oz', גבאי: 'Gabbai',
  שכונת: 'Shchunat', שכונה: 'Shchuna', שכ: 'Shch.', רחובות: 'Rechovot', הרצל: 'Herzl',
  // given names and family names
  משה: 'Moshe', יהודה: 'Yehuda', שמואל: 'Shmuel', ישראל: 'Yisrael', יעקב: 'Yaakov', כהן: 'Cohen', אבי: 'Avi',
  שלום: 'Shalom', אברהם: 'Avraham', שי: 'Shai', לוי: 'Levi', חיים: 'Chaim', ירון: 'Yaron', מיכאל: 'Michael',
  מאיר: 'Meir', מזרחי: 'Mizrachi', רחל: 'Rachel', דיין: 'Dayan', רחמים: 'Rachamim', יצחק: 'Yitzchak',
  פרץ: 'Peretz', עמנואל: 'Emmanuel', יוסף: 'Yosef', בן: 'Ben', אהרון: 'Aharon', אהרן: 'Aharon', אביר: 'Avir',
  גינו: 'Gino', שמאע: 'Shamaa', סימון: 'Simon', אילוז: 'Illouz', שים: 'Shim', יורם: 'Yoram', רענן: 'Raanan',
  דורון: 'Doron', סגל: 'Segal', רחמני: 'Rachmani', אבינו: 'Avinu', ראובן: 'Reuven', מנגסטו: 'Mengistu',
  יצקן: 'Yitzkan', "ג'ורנו": 'Giorno', אסייג: 'Assayag', מוטי: 'Moti', מנדלוביץ: 'Mendelowitz', טוביאנה: 'Tubiana',
  יצחקי: 'Yitzchaki', איילון: 'Ayalon', נגדאי: 'Negdai', יהלום: 'Yahalom', פרידמן: 'Friedman', דנה: 'Dana',
  עלי: 'Eli', ועלי: 'VeEli', מתי: 'Matti', קופמן: 'Kaufman', גאמוס: 'Gamus', די: 'Di', בליטי: 'Bliti',
  אביעד: 'Aviad', אביך: 'Avicha', פומרנץ: 'Pomerantz', נתן: 'Natan', קרא: 'Kara', איוונוב: 'Ivanov', אריאל: 'Ariel',
  רן: 'Ran', דניאל: 'Daniel', מינץ: 'Mintz', חנניה: 'Chananya', מיטל: 'Meital', בוזגלו: 'Buzaglo', צביה: 'Tzvia',
  מתניה: 'Matanya', רייכמן: 'Reichman', ישי: 'Yishai', ישעיה: 'Yeshayahu', יחיאל: 'Yechiel', וקנין: 'Vaknin',
  יורן: 'Yoran', נאקי: 'Naki', גרשון: 'Gershon', בכר: 'Bechar', אשר: 'Asher', אבגי: 'Avgi', עמרם: 'Amram',
  לדוד: 'LeDavid', בנימין: 'Binyamin', ואסתר: 'VeEster', אסלן: 'Aslan', סויסה: 'Suissa', אורי: 'Uri',
  שבתאי: 'Shabtai', יקיר: 'Yakir', גלעד: 'Gilad', ליבר: 'Liber', ינון: 'Yinon', דוינו: 'Duino', אילן: 'Ilan',
  קרסנטי: 'Crescenti', ארז: 'Erez', שעיבי: 'Shaibi', בר: 'Bar', יוחאי: 'Yochai', מורלי: 'Morli', קלר: 'Keller',
  בנצי: 'Bentzi', אנדה: 'Anda', הראל: 'Harel', רווה: 'Rave', דוד: 'David', אוריאל: 'Uriel', תאיר: 'Tair',
  אריה: 'Aryeh', שושנה: 'Shoshana', עופר: 'Ofer', נזר: 'Nezer', הרוש: 'HaRosh', יונתן: 'Yonatan', רוסנר: 'Rosner',
  קרליבך: 'Carlebach', שמעון: 'Shimon', חגי: 'Chagai', אביקסיס: 'Avikasis', ארנון: 'Arnon', סיגל: 'Sigal',
  שושני: 'Shoshani', יריב: 'Yariv', ויצמן: 'Weizmann', חוקוק: 'Chukuk', תומר: 'Tomer', פרטוק: 'Partok',
  עמוס: 'Amos', מנחם: 'Menachem', בלוי: 'Bloy', שמוליק: 'Shmulik', ממו: 'Mamo', צביקה: 'Tzvika', דשל: 'Dashal',
  בוסנינו: 'Bosnino', עודד: 'Oded', שרעבי: 'Sharabi', אלמלם: 'Elmaleh', רוני: 'Roni', איציק: 'Itzik',
  עזרא: 'Ezra', צור: 'Tzur', רונן: 'Ronen', ביטון: 'Bitton', 'א׳': 'A', 'ב׳': 'B', 'ג׳': 'C',
  // common words in synagogue names
  תורה: 'Torah', תפילה: 'Tefila', חכמים: 'Chachamim', צדיקים: 'Tzadikim', אמונה: 'Emuna', ברכה: 'Bracha',
  שמחה: 'Simcha', נחמה: 'Nechama', אליהו: 'Eliyahu', נשמת: 'Nishmat', ספרדי: 'Sephardi', ירושלמי: 'Yerushalmi',
  מרוקאי: 'Moroccan', תימני: 'Yemenite', עיראקי: 'Iraqi', כורדי: 'Kurdish', פרסי: 'Persian', בוכרי: 'Bukharian',
  'ע"ש': 'Erev Shabbat',
};

// letter by letter, for a word that is not in the list
const LETTERS: Record<string, string> = {
  א: 'a', ב: 'b', ג: 'g', ד: 'd', ה: 'h', ו: 'v', ז: 'z', ח: 'ch', ט: 't', י: 'y', כ: 'ch', ך: 'ch', ל: 'l', מ: 'm',
  ם: 'm', נ: 'n', ן: 'n', ס: 's', ע: 'a', פ: 'p', ף: 'f', צ: 'tz', ץ: 'tz', ק: 'k', ר: 'r', ש: 'sh', ת: 't',
};
const HEB = /[א-ת]/;
const PREFIXES: Record<string, string> = { ה: 'Ha', ו: 'Ve', ב: 'Be', ל: 'Le', מ: 'Mi', ש: 'She', כ: 'Ke' };

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A guess at an unknown word: a vowel is put between consonants. */
function guess(word: string): string {
  const chars = [...word].filter((c) => LETTERS[c] !== undefined);
  let out = '';
  chars.forEach((c, i) => {
    const prev = chars[i - 1];
    const isVowelLetter = c === 'ו' || c === 'י' || c === 'א' || c === 'ע';
    if (c === 'ו' && i > 0 && i < chars.length - 1) { out += 'o'; return; }
    if (c === 'י' && i > 0 && i < chars.length - 1) { out += 'i'; return; }
    if ((c === 'א' || c === 'ע') && i > 0) { out += 'a'; return; }
    if (c === 'ה' && i === chars.length - 1 && i > 0) { out += 'a'; return; }
    const consonantAfterConsonant = prev !== undefined && !(prev === 'ו' || prev === 'י' || prev === 'א' || prev === 'ע') && !isVowelLetter;
    if (consonantAfterConsonant && i > 0) out += 'e';
    out += LETTERS[c];
  });
  return cap(out);
}

function word(w: string, depth = 0): string {
  const clean = w.replace(/["'׳״]/g, (m) => (m === '"' || m === '״' ? '"' : m === '׳' ? '׳' : "'"));
  if (WORDS[clean]) return WORDS[clean];
  const noQuote = clean.replace(/["'׳״]/g, '');
  if (WORDS[noQuote]) return WORDS[noQuote];
  if (depth === 0 && noQuote.length > 3 && PREFIXES[noQuote[0]]) {
    const rest = word(noQuote.slice(1), 1);
    if (WORDS[noQuote.slice(1)]) return PREFIXES[noQuote[0]] + rest;
  }
  return guess(noQuote);
}

/** French and Spanish spell some sounds differently from the English base. */
/** An English-spelled transliteration written the way French / Spanish readers expect. */
export const latinFor = (base: string, lang: Exclude<Lang, 'he'>): string => localise(base, lang);

function localise(base: string, lang: Exclude<Lang, 'he'>): string {
  if (lang === 'en') return base;
  if (lang === 'es') {
    return base.replace(/ch/g, 'j').replace(/Ch/g, 'J').replace(/Y(?=[aeiou])/g, 'Y');
  }
  // fr
  return base
    .replace(/Ch/g, '§§').replace(/ch/g, '§')
    .replace(/Sh/g, 'Ch').replace(/sh/g, 'ch')
    .replace(/§§/g, "'H").replace(/§/g, "'h")
    .replace(/Tz/g, 'Ts').replace(/tz/g, 'ts')
    .replace(/u/g, 'ou').replace(/U/g, 'Ou');
}

/**
 * Names that are quotations or fixed phrases, where word-by-word spelling
 * would be wrong ("עלי" is Eli as a first name, Alei in a verse).
 */
const PHRASES: Record<string, string> = {
  'עלי עשור ועלי נבל': "Alei Asor Ve'Alei Nevel",
  'עלי עשור': 'Alei Asor',
};
const PHRASE_KEYS = Object.keys(PHRASES).sort((a, b) => b.length - a.length);

const bare = (s: string) => s.replace(/["'׳״”“\s]/g, '');
const NAMES = new Map<string, string>(Object.entries(SYNAGOGUE_NAMES).map(([he, en]) => [bare(he), en]));

const cache = new Map<string, string>();

/** The text with its Hebrew words written in Latin letters; other characters stay. */
export function transliterate(text: string, lang: Lang): string {
  if (lang === 'he' || !text || !HEB.test(text)) return text;
  const key = lang + '|' + text;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const whole = NAMES.get(bare(text));
  if (whole) { const res = localise(whole, lang); cache.set(key, res); return res; }
  const hitPhrase = PHRASE_KEYS.find((k) => text.includes(k));
  if (hitPhrase) {
    const i = text.indexOf(hitPhrase);
    const res = transliterate(text.slice(0, i), lang) + localise(PHRASES[hitPhrase], lang) + transliterate(text.slice(i + hitPhrase.length), lang);
    cache.set(key, res);
    return res;
  }
  const out = text.replace(/[א-ת]+(?:["'׳״][א-ת]+)*['׳]?/g, (w) => localise(word(w), lang));
  cache.set(key, out);
  return out;
}
