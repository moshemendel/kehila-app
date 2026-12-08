// Copy of src/i18n/shiurText.ts (the app's own shiur wording). Keep in step.
type Lang = 'he' | 'en' | 'fr' | 'es';

/** French / Spanish spelling of an English-spelled word (see translit.ts). */
function latinFor(base: string, lang: Exclude<Lang, 'he'>): string {
  if (lang === 'en') return base;
  if (lang === 'es') return base.replace(/ch/g, 'j').replace(/Ch/g, 'J');
  return base
    .replace(/Ch/g, '§§').replace(/ch/g, '§')
    .replace(/Sh/g, 'Ch').replace(/sh/g, 'ch')
    .replace(/§§/g, "'H").replace(/§/g, "'h")
    .replace(/Tz/g, 'Ts').replace(/tz/g, 'ts')
    .replace(/u/g, 'ou').replace(/U/g, 'Ou');
}

/**
 * The words of shiur titles and notes ("גמרא ברכות", "הלכות ופרשת שבוע",
 * "לאחר ערבית ולמשך שעה") in English, French and Spanish — a dictionary plus a
 * little grammar, so common titles read properly with no translation service.
 *
 * translateShiurTitle / translateShiurNote return undefined unless EVERY word
 * is known: half a title in two languages is worse than the Hebrew.
 * Names of books and tractates are spelled the way each community writes them
 * (Consistoire in French, Aish Latino in Spanish); where a form is not given,
 * the French and Spanish ones are derived from the English spelling.
 */
type Entry = string | [string, string?, string?];
const form = (e: Entry, lang: Exclude<Lang, 'he'>): string => {
  const [en, fr, es] = typeof e === 'string' ? [e] : e;
  if (lang === 'en') return en;
  if (lang === 'fr') return fr ?? latinFor(en, 'fr');
  return es ?? latinFor(en, 'es');
};

/** Subjects and books: whole phrases, longest match first. */
const TERMS: Record<string, Entry> = {
  'גמרא': ['Gemara', 'Guemara', 'Guemará'],
  'דף יומי': 'Daf Yomi',
  'הלכות': ['Halachot', 'Halakhot', 'Halajot'],
  'הלכה': ['Halacha', 'Halakha', 'Halajá'],
  'שיעור': ['Class', 'Cours', 'Clase'],
  'שיעור תורה': ['Torah class', 'Cours de Torah', 'Clase de Torá'],
  'פרשת שבוע': ['Weekly Torah portion', 'Paracha de la semaine', 'Parashá de la semana'],
  'פרשת השבוע': ['Weekly Torah portion', 'Paracha de la semaine', 'Parashá de la semana'],
  'חומש': ['Chumash', "'Houmach", 'Jumash'],
  'כולל': ['Kollel', 'Collel', 'Kolel'],
  'כולל בוקר': ['Morning kollel', 'Collel du matin', 'Kolel de la mañana'],
  'כולל ערב': ['Evening kollel', 'Collel du soir', 'Kolel de la tarde'],
  'כולל לילה': ['Night kollel', 'Collel de nuit', 'Kolel nocturno'],
  'כולל אברכים': ['Kollel for avreichim', 'Collel pour avrékhim', 'Kolel para avrejim'],
  'כולל מדרשיה': ['Kollel & midrashia', 'Collel et midrachia', 'Kolel y midrashá'],
  'רמב"ם': 'Rambam',
  'רמב"ן': 'Ramban',
  'עין יעקב': 'Ein Yaakov',
  'יסודות התלמוד': ['Foundations of the Talmud', 'Fondements du Talmud', 'Fundamentos del Talmud'],
  'בן איש חי': ['Ben Ish Chai', "Ben Ich 'Haï", 'Ben Ish Jai'],
  'פלא יועץ': ['Pele Yoetz', 'Pélé Yoets', 'Pele Yoetz'],
  'מוסר': ['Mussar', 'Moussar', 'Musar'],
  'נביא': ['Prophets', 'Prophètes', 'Profetas'],
  'נ"ך': ['Nach', 'Nakh', 'Naj'],
  'תנ"ך': ['Tanach', 'Tanakh', 'Tanaj'],
  'תנך': ['Tanach', 'Tanakh', 'Tanaj'],
  'שולחן ערוך': ['Shulchan Aruch', 'Choulkhan Aroukh', 'Shulján Aruj'],
  'משנה ברורה': ['Mishnah Berurah', 'Michna Beroura', 'Mishná Berurá'],
  'משניות': ['Mishnayot', 'Michnayot', 'Mishnayot'],
  'זוהר': 'Zohar',
  'אורחות צדיקים': ['Orchot Tzaddikim', 'Orhot Tsadikim', 'Orjot Tzadikim'],
  'ליקוטי מוהר"ן': ['Likutei Moharan', 'Likouté Moharan', 'Likutei Moharán'],
  'ליקוטי תורה': ['Likutei Torah', 'Likouté Torah', 'Likutei Torá'],
  'ליקוטי הלכות': ['Likutei Halachot', 'Likouté Halakhot', 'Likutei Halajot'],
  'אור החיים': ['Or HaChaim', "Or Ha'Haïm", 'Or HaJaim'],
  'שמירת הלשון': ['Shemirat HaLashon', 'Chmirat Halachone', 'Shemirat HaLashón'],
  'פירוש התפילה': ['Meaning of the prayers', 'Sens des prières', 'Significado de las oraciones'],
  'סידור התפילה': ['The prayer book', 'Le Sidour', 'El sidur'],
  'תניא': ['Tanya', 'Tanya', 'Tania'],
  'ספר התניא': ['Sefer HaTanya', 'Sefer HaTanya', 'Sefer HaTania'],
  'ספר החינוך': ['Sefer HaChinuch', "Sefer Ha'Hinoukh", 'Sefer HaJinuj'],
  'חובת הלבבות': ['Chovot HaLevavot', "'Hovot HaLevavot", 'Jovot HaLevavot'],
  'שער הביטחון': ['Shaar HaBitachon', "Chaar HaBita'hon", 'Shaar HaBitajón'],
  'מ"ח קנייני תורה': ['48 ways to acquire Torah', "Les 48 façons d'acquérir la Torah", 'Las 48 formas de adquirir la Torá'],
  'כתבי המהר"ל': ['Writings of the Maharal', 'Écrits du Maharal', 'Escritos del Maharal'],
  'אורות לראי"ה': ['Orot of Rav Kook', 'Orot du Rav Kook', 'Orot del Rav Kook'],
  'ספר אורות': 'Sefer Orot',
  'פרקי אבות': ['Pirkei Avot', 'Pirké Avot', 'Pirkei Avot'],
  'חסידות': ['Chassidut', "'Hassidout", 'Jasidut'],
  'מאמרי חסידות': ['Chassidic discourses', 'Discours hassidiques', 'Discursos jasídicos'],
  'חסידות נשים': ["Women's Chassidut", 'Hassidout pour femmes', 'Jasidut para mujeres'],
  'ספר חסידים': ['Sefer Chassidim', "Sefer 'Hassidim", 'Sefer Jasidim'],
  'חק לישראל': ["Chok LeYisrael", "'Hok LeIsraël", 'Jok LeIsrael'],
  'מסילת ישרים': ['Mesillat Yesharim', 'Messilat Yécharim', 'Mesilat Yesharim'],
  'כשרות המאכלים': ['Kashrut of foods', 'Cacheroute des aliments', 'Kashrut de los alimentos'],
  'כשרות': ['Kashrut', 'Cacheroute', 'Kashrut'],
  'אמונה': ['Emunah', 'Émouna', 'Emuná'],
  'מחשבה': ['Jewish thought', 'Pensée juive', 'Pensamiento judío'],
  'ביטחון': ['Bitachon', "Bita'hon", 'Bitajón'],
  'השקפה': ['Jewish outlook', 'Conception juive', 'Cosmovisión judía'],
  'חיזוק': ['Spiritual strengthening', 'Renforcement spirituel', 'Fortalecimiento espiritual'],
  'הכרת הדרך': ['Finding the way', 'Trouver la voie', 'Encontrar el camino'],
  'זוגיות': ['Relationships', 'Couple', 'Pareja'],
  'שלום בית': ['Shalom Bayit', 'Chalom Bayit', 'Shalom Bait'],
  'שלום בית לנשואים': ['Shalom Bayit for married couples', 'Chalom Bayit pour les couples mariés', 'Shalom Bait para matrimonios'],
  'מעשיות': ['Stories', 'Récits', 'Relatos'],
  'הילולות צדיקים': ["Tzaddikim's hilulot", 'Hilloulot des Justes', 'Hilulot de los justos'],
  'חברותות': ['Chavrutot', 'Havrouta', 'Javrutot'],
  'מדרשה לרווקות': ['Midrasha for single women', 'Midrasha pour jeunes filles', 'Midrashá para solteras'],
  'מדרשה לנשואות ורווקות': ['Midrasha for married and single women', 'Midrasha pour femmes mariées et célibataires', 'Midrashá para casadas y solteras'],
  'מדרשה לנוער': ['Midrasha for youth', 'Midrasha pour la jeunesse', 'Midrashá para jóvenes'],
  'מדרשת בנות': ["Girls' midrasha", 'Midrasha pour filles', 'Midrashá para chicas'],
  'מיקום משתנה': ['Location varies', 'Lieu variable', 'Lugar variable'],
  'שיעור לנשים': ["Women's class", 'Cours pour femmes', 'Clase para mujeres'],
  'שיעור בשפה האנגלית': ['Class in English', 'Cours en anglais', 'Clase en inglés'],
  'אחד על אחד עם רבני לב לאחים': ['One-on-one with Lev LeAchim rabbis', 'En tête-à-tête avec les rabbins de Lev LeAchim', 'Uno a uno con los rabinos de Lev LeAchim'],
  'אליבא דהלכתא': ["Aliba d'Halchata", "Aliba d'Halakhta", "Aliba d'Halchata"],
};

const LANG_WORDS: Record<string, Entry> = {
  'אנגלית': ['English', 'anglais', 'inglés'], 'באנגלית': ['in English', 'en anglais', 'en inglés'],
  'רוסית': ['Russian', 'russe', 'ruso'], 'צרפתית': ['French', 'français', 'francés'],
  'זום': 'Zoom', 'נשים': ['women', 'femmes', 'mujeres'],
};

const TRACTATES: Record<string, string> = {
  'ברכות': 'Berachot', 'שבת': 'Shabbat', 'עירובין': 'Eruvin', 'פסחים': 'Pesachim', 'שקלים': 'Shekalim',
  'יומא': 'Yoma', 'סוכה': 'Sukkah', 'ביצה': 'Beitzah', 'ראש השנה': 'Rosh Hashanah', 'תענית': 'Taanit',
  'מגילה': 'Megillah', 'מועד קטן': 'Moed Katan', 'חגיגה': 'Chagigah', 'יבמות': 'Yevamot', 'כתובות': 'Ketubot',
  'נדרים': 'Nedarim', 'נזיר': 'Nazir', 'סוטה': 'Sotah', 'גיטין': 'Gittin', 'קידושין': 'Kiddushin',
  'בבא קמא': 'Bava Kamma', 'בבא מציעא': 'Bava Metzia', 'בבא בתרא': 'Bava Batra', 'סנהדרין': 'Sanhedrin',
  'מכות': 'Makkot', 'שבועות': 'Shevuot', 'עבודה זרה': 'Avodah Zarah', 'הוריות': 'Horayot', 'זבחים': 'Zevachim',
  'מנחות': 'Menachot', 'חולין': 'Chullin', 'בכורות': 'Bechorot', 'ערכין': 'Arachin', 'תמורה': 'Temurah',
  'כריתות': 'Keritot', 'מעילה': 'Meilah', 'נידה': 'Niddah',
};

const TIME_ANCHORS: Record<string, Entry> = {
  'מנחה': ['Mincha', "Min'ha", 'Minjá'], 'מנחה גדולה': ['Mincha Gedolah', "Min'ha Guedola", 'Minjá Gedolá'],
  'מנחה קטנה ראשונה': ['the first Mincha Ketanah', "la première Min'ha Ketana", 'la primera Minjá Ketaná'],
  'מנחה קטנה': ['Mincha Ketanah', "Min'ha Ketana", 'Minjá Ketaná'],
  'ערבית': ['Maariv', 'Arvit', 'Maariv'], 'תפילת ערבית': ['Maariv', 'Arvit', 'Maariv'], 'ערבית שניה': ['the second Maariv', "le deuxième Arvit", 'el segundo Maariv'],
  'שחרית': ['Shacharit', "Cha'harit", 'Shajarit'], 'מנין שחרית ראשון': ['the first Shacharit minyan', "le premier minyan de Cha'harit", 'el primer minián de Shajarit'],
  'רבנו תם': ['Rabbeinu Tam', 'Rabbénou Tam', 'Rabenu Tam'], 'כניסת שבת': ['Shabbat starts', 'le début de Chabbat', 'la entrada del Shabat'],
  'שיר השירים': ['Shir HaShirim', 'Chir HaChirim', 'Shir HaShirim'],
};

function times(n: string, lang: Exclude<Lang, 'he'>): string {
  return lang === 'en' ? `${n} minutes` : lang === 'fr' ? `${n} minutes` : `${n} minutos`;
}

const connector = (lang: Exclude<Lang, 'he'>) => (lang === 'en' ? ' & ' : lang === 'fr' ? ' et ' : ' y ');

/** One chunk of a title: a term, "גמרא X", "הלכות X", or a term with a trailing language/zoom note. */
function chunk(raw: string, lang: Exclude<Lang, 'he'>): string | undefined {
  const s = raw.trim();
  if (!s) return undefined;
  if (TERMS[s]) return form(TERMS[s], lang);
  let m = s.match(/^(?:גמרא )?מסכת (.+)$/) ?? s.match(/^גמרא (.+)$/);
  if (m && TRACTATES[m[1]]) return `${form(TERMS['גמרא'], lang)} ${latinFor(TRACTATES[m[1]], lang)}`;
  if (s.startsWith('מסכת ') && TRACTATES[s.slice(5)]) return `${lang === 'en' ? 'Tractate' : lang === 'fr' ? 'Traité' : 'Tratado'} ${latinFor(TRACTATES[s.slice(5)], lang)}`;
  m = s.match(/^הלכות (.+)$/);
  if (m) {
    const topic = HALACHA_TOPICS[m[1]];
    if (topic) return `${form(TERMS['הלכות'], lang)} ${form(topic, lang)}`;
  }
  m = s.match(/^(.+?) על (.+)$/);
  if (m && TERMS[m[1]] && TERMS[m[2]]) {
    const on = lang === 'en' ? ' on ' : lang === 'fr' ? ' sur ' : ' sobre ';
    return form(TERMS[m[1]], lang) + on + form(TERMS[m[2]], lang);
  }
  if (TRACTATES[s]) return latinFor(TRACTATES[s], lang);
  // "<term> <something else known>": the longest known term first ("מוסר ספר חסידים").
  for (const k of Object.keys(TERMS).sort((a, b) => b.length - a.length)) {
    if (s.startsWith(k + ' ')) {
      const rest = chunk(s.slice(k.length + 1), lang);
      if (rest) return `${form(TERMS[k], lang)} – ${rest}`;
    }
  }
  m = s.match(/^(.+?) \((.+)\)$/);
  if (m) {
    const base = chunk(m[1], lang);
    const note = LANG_WORDS[m[2]];
    if (base && note) return `${base} (${form(note, lang)})`;
  }
  m = s.match(/^(.+?) (באנגלית|\(באנגלית\)) ?(\(זום\))?$/);
  if (m) { const base = chunk(m[1], lang); if (base) return `${base} (${form(LANG_WORDS['באנגלית'], lang)})`; }
  return undefined;
}

const HALACHA_TOPICS: Record<string, Entry> = {
  'שבת': ['Shabbat', 'Chabbat', 'Shabat'],
};


/** Joins pieces split on commas, "+", "-", and the Hebrew "ו" prefix. */
export function translateShiurTitle(he: string, lang: Lang): string | undefined {
  if (lang === 'he' || !/[א-ת]/.test(he)) return undefined;
  const text = he.trim();
  const whole = chunk(text, lang);
  if (whole) return whole;
  // Split into pieces, remembering what joined them.
  const parts = text.split(/(\s*,\s*|\s*\+\s*|\s+-\s+|\s+ו(?=[א-ת]))/);
  if (parts.length < 3) return undefined;
  let out = '';
  for (let i = 0; i < parts.length; i += 2) {
    const piece = chunk(parts[i], lang);
    if (!piece) return undefined;
    if (i > 0) {
      const sep = parts[i - 1];
      out += /ו/.test(sep) ? connector(lang) : /\+/.test(sep) ? ' + ' : /-/.test(sep) ? ' – ' : ', ';
    }
    out += piece;
  }
  return out;
}

/** When a shiur is held, relative to a prayer: "לאחר ערבית ולמשך שעה". */
export function translateShiurNote(he: string, lang: Lang): string | undefined {
  if (lang === 'he' || !/[א-ת]/.test(he)) return undefined;
  const L = lang;
  const s = he.trim();
  const fixed: Record<string, [string, string, string]> = {
    'כיבוד קל שתייה חמה': ['Light refreshments and hot drinks', 'Collation légère et boissons chaudes', 'Refrigerio ligero y bebidas calientes'],
    'לאברכים ובחורי ישיבות': ['For avreichim and yeshiva students', 'Pour avrékhim et étudiants de yéchiva', 'Para avrejim y alumnos de yeshivá'],
    'אין שיעורים. אברכים זמינים ללמוד בחברותא עם בעלי בתים': [
      'No classes. Avreichim are available to learn b’chavruta with community members',
      'Pas de cours. Des avrékhim sont disponibles pour étudier en havrouta avec les fidèles',
      'No hay clases. Hay avrejim disponibles para estudiar en javruta con miembros de la comunidad'],
  };
  if (fixed[s]) return fixed[s][L === 'en' ? 0 : L === 'fr' ? 1 : 2];

  const anchor = (a: string): string | undefined => (TIME_ANCHORS[a.trim()] ? form(TIME_ANCHORS[a.trim()], L) : undefined);
  const dur = (d: string): string | undefined => {
    if (d === 'שעה') return L === 'en' ? 'an hour' : L === 'fr' ? 'une heure' : 'una hora';
    const m = d.match(/^(\d+) דק(?:ות)?$/);
    return m ? times(m[1], L) : undefined;
  };
  const T = {
    before: L === 'en' ? 'before' : L === 'fr' ? 'avant' : 'antes de',
    after: L === 'en' ? 'After' : L === 'fr' ? 'Après' : 'Después de',
    afterLow: L === 'en' ? 'after' : L === 'fr' ? 'après' : 'después de',
    near: L === 'en' ? 'Right before or after' : L === 'fr' ? 'Juste avant ou après' : 'Justo antes o después de',
    between: L === 'en' ? 'Between' : L === 'fr' ? 'Entre' : 'Entre',
    and: L === 'en' ? 'and' : L === 'fr' ? 'et' : 'y',
    forLen: L === 'en' ? 'for' : L === 'fr' ? 'pendant' : 'durante',
    until: L === 'en' ? 'until' : L === 'fr' ? 'jusqu’à' : 'hasta las',
  };
  const tail = (rest: string): string | undefined => {
    if (!rest) return '';
    let m = rest.match(/^ו?למשך (.+)$/);
    if (m) { const d = dur(m[1]); return d ? ` ${T.forLen} ${d}` : undefined; }
    m = rest.match(/^ועד (\d{1,2}:\d{2})$/);
    if (m) return ` ${T.until} ${m[1]}`;
    return undefined;
  };

  let m = s.match(/^(?:(\d+) דק(?:ות)?|שעה) לפני (.+)$/);
  if (m) {
    const a = anchor(m[2]); if (!a) return undefined;
    const d = m[1] ? times(m[1], L) : (L === 'en' ? 'An hour' : L === 'fr' ? 'Une heure' : 'Una hora');
    return `${d[0].toUpperCase()}${d.slice(1)} ${T.before} ${a}`;
  }
  m = s.match(/^(\d+) דקות אחרי (.+?) (ועד \d{1,2}:\d{2})$/);
  if (m) { const a = anchor(m[2]); const t = tail(m[3]); return a && t !== undefined ? `${times(m[1], L)} ${T.afterLow} ${a}${t}` : undefined; }
  m = s.match(/^(\d+) דק לפני (.+)$/);
  if (m) { const a = anchor(m[2]); return a ? `${times(m[1], L)} ${T.before} ${a}` : undefined; }
  m = s.match(/^(?:אחרי|לאחר) (.+?)(?: (ו?למשך .+|ועד \d{1,2}:\d{2}))?$/);
  if (m) { const a = anchor(m[1]); const t = tail(m[2] ?? ''); return a && t !== undefined ? `${T.after} ${a}${t}` : undefined; }
  m = s.match(/^(?:אחרי|לאחר) (.+?) ו?למשך (\d+) דקות$/);
  if (m) { const a = anchor(m[1]); return a ? `${T.after} ${a} ${T.forLen} ${times(m[2], L)}` : undefined; }
  m = s.match(/^סמוך ל(.+)$/);
  if (m) { const a = anchor(m[1]); return a ? `${T.near} ${a}` : undefined; }
  m = s.match(/^בין (.+?) ל(.+)$/);
  if (m) { const a = anchor(m[1]), b = anchor(m[2]); return a && b ? `${T.between} ${a} ${T.and} ${b}` : undefined; }
  return undefined;
}
